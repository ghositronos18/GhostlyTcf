import { ReadingRunner } from "@/components/reading/ReadingRunner";

export const dynamic = "force-dynamic";

interface ReadingRunnerPageProps {
  params: Promise<{ testId: string }>;
  searchParams: Promise<{ attempt?: string | string[] }>;
}

export default async function ReadingRunnerPage({
  params,
  searchParams,
}: ReadingRunnerPageProps) {
  const { testId } = await params;
  const query = await searchParams;
  const attemptParam = Array.isArray(query.attempt)
    ? query.attempt[0]
    : query.attempt;

  // Only the identifiers cross into the client. The test record (with answer
  // keys) is loaded through the attempt API, never through RSC props.
  return (
    <ReadingRunner testId={testId} initialAttemptId={attemptParam ?? null} />
  );
}
