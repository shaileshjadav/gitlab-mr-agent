import {
  context as otelContext,
  trace as otelTrace,
  SpanStatusCode,
  type Span as OtelSpan,
} from "@opentelemetry/api";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { ATTR_SERVICE_NAME } from "@opentelemetry/semantic-conventions";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import { BatchSpanProcessor } from "@opentelemetry/sdk-trace-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import type { Span, SpanData, Trace, TracingProcessor } from "@openai/agents";

// Agents SDK spans carry very different shapes per type; pull out whatever's
// useful as attributes instead of dumping the whole object (payloads like
// generation input/output can be large and are already visible via console logs).
function addUsageAttrs(
  attrs: Record<string, string | number | boolean>,
  usage:
    | {
        input_tokens?: number;
        output_tokens?: number;
        requests?: number;
        total_tokens?: number;
      }
    | undefined,
) {
  if (!usage) return;
  if (usage.input_tokens != null)
    attrs["gen_ai.usage.input_tokens"] = usage.input_tokens;
  if (usage.output_tokens != null)
    attrs["gen_ai.usage.output_tokens"] = usage.output_tokens;
  if (usage.total_tokens != null)
    attrs["gen_ai.usage.total_tokens"] = usage.total_tokens;
  if (usage.requests != null) attrs["gen_ai.usage.requests"] = usage.requests;
}

function attributesFor(
  data: SpanData,
): Record<string, string | number | boolean> {
  const attrs: Record<string, string | number | boolean> = {
    "openai.span_type": data.type,
  };
  switch (data.type) {
    case "agent":
      attrs["agent.name"] = data.name;
      if (data.output_type) attrs["agent.output_type"] = data.output_type;
      if (data.tools?.length) attrs["agent.tools"] = data.tools.join(",");
      break;
    case "generation":
      // The Agents SDK's chat-completions model never writes token counts onto the
      // generation span itself — it only accumulates them onto the enclosing turn/task
      // spans (see @openai/agents-core runner/tracing.ts finishRunnerSpan). Usage here
      // would only ever come from a model provider that populates it directly.
      if (data.model) attrs["gen_ai.request.model"] = data.model;
      addUsageAttrs(
        attrs,
        data.usage as { input_tokens?: number; output_tokens?: number },
      );
      break;
    case "turn":
      attrs["turn.number"] = data.turn;
      attrs["turn.agent_name"] = data.agent_name;
      addUsageAttrs(attrs, data.usage);
      break;
    case "task":
      attrs["task.name"] = data.name;
      addUsageAttrs(attrs, data.usage);
      break;
    case "function":
      attrs["function.name"] = data.name;
      break;
    case "handoff":
      if (data.from_agent) attrs["handoff.from_agent"] = data.from_agent;
      if (data.to_agent) attrs["handoff.to_agent"] = data.to_agent;
      break;
    case "guardrail":
      attrs["guardrail.name"] = data.name;
      attrs["guardrail.triggered"] = data.triggered;
      break;
    case "custom":
      attrs["custom.name"] = data.name;
      break;
  }
  return attrs;
}

/**
 * Bridges the Agents SDK tracing lifecycle onto a real OTel span tree and
 * exports it via OTLP/HTTP, so runs show up in a normal OTel backend (Jaeger,
 * Tempo, SigNoz, etc.) instead of (or in addition to) the OpenAI tracing UI.
 *
 * IDs are not shared with OTel (OTel requires its own 16/32-hex ID formats) —
 * parent/child structure is preserved via OTel's own Context propagation, and
 * the original Agents SDK trace/span IDs are kept as attributes for cross-referencing.
 */
export function createOtelTraceProcessor(options?: {
  serviceName?: string;
  endpoint?: string;
}): TracingProcessor {
  const endpoint =
    options?.endpoint ??
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT ??
    "http://localhost:4318/v1/traces";

  const provider = new NodeTracerProvider({
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]:
        options?.serviceName ??
        process.env.OTEL_SERVICE_NAME ??
        "code-reviewer",
    }),
    spanProcessors: [
      new BatchSpanProcessor(new OTLPTraceExporter({ url: endpoint })),
    ],
  });
  const tracer = provider.getTracer("agent-sdk-review");

  // Keyed by Agents SDK trace/span id -> the live OTel span standing in for it.
  const liveSpans = new Map<string, OtelSpan>();

  function startChild(
    name: string,
    parentKey: string | null,
    id: string,
    startTimeIso: string | null,
  ) {
    const parent = parentKey ? liveSpans.get(parentKey) : undefined;
    const ctx = parent
      ? otelTrace.setSpan(otelContext.active(), parent)
      : otelContext.active();
    const span = tracer.startSpan(
      name,
      { startTime: startTimeIso ? new Date(startTimeIso) : undefined },
      ctx,
    );
    liveSpans.set(id, span);
    return span;
  }

  return {
    start() {
      // NodeTracerProvider registers its span processors on construction; nothing else to start.
    },

    async onTraceStart(trace: Trace) {
      const span = startChild(trace.name, null, `trace:${trace.traceId}`, null);
      span.setAttribute("openai.trace_id", trace.traceId);
      if (trace.groupId) span.setAttribute("openai.group_id", trace.groupId);
    },

    async onTraceEnd(trace: Trace) {
      const span = liveSpans.get(`trace:${trace.traceId}`);
      span?.end();
      liveSpans.delete(`trace:${trace.traceId}`);
    },

    async onSpanStart(span: Span<SpanData>) {
      const parentKey = span.parentId
        ? `span:${span.parentId}`
        : `trace:${span.traceId}`;
      const name =
        "name" in span.spanData
          ? (span.spanData as { name: string }).name
          : span.spanData.type;
      const otel = startChild(
        name,
        parentKey,
        `span:${span.spanId}`,
        span.startedAt,
      );
      otel.setAttribute("openai.trace_id", span.traceId);
      otel.setAttribute("openai.span_id", span.spanId);
      for (const [key, value] of Object.entries(attributesFor(span.spanData))) {
        otel.setAttribute(key, value);
      }
    },

    async onSpanEnd(span: Span<SpanData>) {
      const otel = liveSpans.get(`span:${span.spanId}`);
      if (!otel) return;
      // Some fields (e.g. turn/task usage, generation output) are only populated on
      // spanData right before the span ends, so attributes must be re-applied here —
      // setting them only in onSpanStart misses anything filled in after that point.
      for (const [key, value] of Object.entries(attributesFor(span.spanData))) {
        otel.setAttribute(key, value);
      }
      if (span.error) {
        otel.setStatus({
          code: SpanStatusCode.ERROR,
          message: span.error.message,
        });
        otel.recordException(span.error.message);
      }
      otel.end(span.endedAt ? new Date(span.endedAt) : undefined);
      liveSpans.delete(`span:${span.spanId}`);
    },

    async shutdown(timeout?: number) {
      await provider.shutdown();
      void timeout;
    },

    async forceFlush() {
      await provider.forceFlush();
    },
  };
}
