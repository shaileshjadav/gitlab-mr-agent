import {Agent, tool, run, OpenAIResponsesModel, setDefaultOpenAIClient } from "@openai/agents";
import OpenAI from "openai";
import {z} from "zod";
import *  as dotenv from "dotenv";
dotenv.config();

console.log("proces,env", process.env.OPENAI_API_KEY, process.env.OPENAI_BASE_URL, process.env.LLM_MODEL);
const customOpenAIClient = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    baseURL: process.env.OPENAI_BASE_URL,
});

// Pass the custom client instance to the Agents SDK
setDefaultOpenAIClient(customOpenAIClient);

const searchFiles = tool({
    name:'search_files',
    description: "Search files references for code review",
    parameters: z.object({query:z.string()}),
    async execute(){
        return 'files are +app/index.js, src/helper.js'
    }
})

const agent = new Agent({
    name: "Code reviewer",
    instructions: "You are code reviewer AI agent. Find relevant tool to review code",
    tools: [searchFiles],
    model: process.env.LLM_MODEL,
})

const result = await run(
  agent,
  "You are code reviewer"
);

console.log(result.finalOutput);