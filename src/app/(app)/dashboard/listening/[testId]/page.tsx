import { ListeningRunner } from "@/components/listening/ListeningRunner";

export const dynamic = "force-dynamic";

interface ListeningRunnerPageProps {
  params: Promise<{ testId: string }>;
  searchParams: Promise<{ attempt?: string | string[] }>;
}

export default async function ListeningRunnerPage({
  params,
  searchParams,
}: ListeningRunnerPageProps) {
  const { testId } = await params;
  const query = await searchParams;
  const attemptParam = Array.isArray(query.attempt)
    ? query.attempt[0]
    : query.attempt;

  return (
    <ListeningRunner
      testId={testId}
      initialAttemptId={attemptParam ?? null}
    />
  );
}
