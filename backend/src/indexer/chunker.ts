import { CodeParser, FileExtension } from "./codeParser.js";
import { countTokens } from "../util/gpt-tokenizer.js";

export type Chunks = Record<number, string>;

export abstract class Chunker {
  protected encodingName: string;

  constructor(encodingName: string = "gpt-4") {
    this.encodingName = encodingName;
  }

  abstract chunk(content: string, tokenLimit: number): Chunks;
  abstract getChunk(chunkedContent: Chunks, chunkNumber: number): string;

  static printChunks(chunks: Chunks): void {
    for (const [chunkNumber, chunkCode] of Object.entries(chunks)) {
      console.log(`Chunk ${chunkNumber}:`);
      console.log("=".repeat(40));
      console.log(chunkCode);
      console.log("=".repeat(40));
    }
  }

  static consolidateChunksIntoFile(chunks: Chunks): string {
    return Object.values(chunks).join("\n");
  }

  static countLines(consolidatedChunks: string): number {
    return consolidatedChunks.split("\n").length;
  }
}

export class CodeChunker extends Chunker {
  private fileExtension: FileExtension;

  constructor(fileExtension: FileExtension, encodingName: string = "gpt-4") {
    super(encodingName);
    this.fileExtension = fileExtension;
  }

  chunk(code: string, tokenLimit: number): Chunks {
    const codeParser = new CodeParser(this.fileExtension);
    const chunks: Chunks = {};
    const lines = code.split("\n");

    let tokenCount = 0;
    let i = 0;
    let chunkNumber = 1;
    let startLine = 0;

    const rawBreakpoints = [
      ...codeParser.getLinesForPointsOfInterest(code, this.fileExtension),
    ].sort((a, b) => a - b);
    const comments = new Set(
      codeParser.getLinesForComments(code, this.fileExtension),
    );

    // Pull each breakpoint back to the start of any comment block directly above it,
    // so a docstring/decorator stays attached to the function or class it precedes.
    const adjustedBreakpoints: number[] = [];
    for (const bp of rawBreakpoints) {
      let currentLine = bp - 1;
      let highestCommentLine: number | null = null;

      while (comments.has(currentLine)) {
        highestCommentLine = currentLine;
        currentLine -= 1;
      }

      adjustedBreakpoints.push(
        highestCommentLine !== null ? highestCommentLine : bp,
      );
    }

    const breakpoints = [...new Set(adjustedBreakpoints)].sort((a, b) => a - b);

    while (i < lines.length) {
      const line = lines[i];
      const newTokenCount = countTokens(line, this.encodingName);

      if (tokenCount + newTokenCount > tokenLimit) {
        // Find the last breakpoint at or before the current line.
        let stopLine: number;
        if (breakpoints.includes(i)) {
          stopLine = i;
        } else {
          const priorBreakpoints = breakpoints.filter((x) => x < i);
          stopLine = Math.max(
            priorBreakpoints.length ? Math.max(...priorBreakpoints) : startLine,
            startLine,
          );
        }

        if (stopLine === startLine && !breakpoints.includes(i)) {
          // No breakpoint reached yet — keep advancing rather than splitting mid-block.
          tokenCount += newTokenCount;
          i += 1;
        } else if (stopLine === startLine && i === stopLine) {
          // The current line itself is a breakpoint with nothing accumulated yet.
          tokenCount += newTokenCount;
          i += 1;
        } else if (stopLine === startLine && breakpoints.includes(i)) {
          const currentChunk = lines.slice(startLine, stopLine).join("\n");
          if (currentChunk.trim()) {
            chunks[chunkNumber] = currentChunk;
            chunkNumber += 1;
          }
          tokenCount = 0;
          startLine = i;
          i += 1;
        } else {
          const currentChunk = lines.slice(startLine, stopLine).join("\n");
          if (currentChunk.trim()) {
            chunks[chunkNumber] = currentChunk;
            chunkNumber += 1;
          }
          i = stopLine;
          tokenCount = 0;
          startLine = stopLine;
        }
      } else {
        tokenCount += newTokenCount;
        i += 1;
      }
    }

    const remaining = lines.slice(startLine).join("\n");
    if (remaining.trim()) {
      chunks[chunkNumber] = remaining;
    }

    return chunks;
  }

  getChunk(chunkedCodebase: Chunks, chunkNumber: number): string {
    return chunkedCodebase[chunkNumber];
  }
}
