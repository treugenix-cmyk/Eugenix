import { handleVoice } from "../../../lib/voice-server";

export async function POST(request:Request) {
  return handleVoice(request,process.env.OPENAI_API_KEY);
}
