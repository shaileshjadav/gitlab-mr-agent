/**
 * Pure-JS tokenizer, no native bindings/build step — keeps this in line
 * with the "no runtime compilation" goal for the parser package too.
 */
import { encode } from "gpt-tokenizer";

export function countTokens(
  text: string,
  _encodingName: string = "gpt-4",
): number {
  return encode(text).length;
}
