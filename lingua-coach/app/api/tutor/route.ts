import { handleTutor, tutorStatus } from "../../../lib/tutor-server";

export async function GET() {
  return tutorStatus(process.env.OPENAI_API_KEY);
}

export async function POST(request: Request) {
  return handleTutor(request, {
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    OPENAI_MODEL: process.env.OPENAI_MODEL,
  });
}
