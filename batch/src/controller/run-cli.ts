export async function runCli(
  usage: string,
  fallbackError: string,
  run: (argument: string) => Promise<unknown>,
  accepts: (argument: string) => boolean = () => true,
  args = process.argv.slice(2),
): Promise<void> {
  const [argument, ...extra] = args;
  if (argument === undefined || extra.length > 0 || !accepts(argument)) {
    console.error(usage);
    process.exitCode = 1;
    return;
  }

  try {
    await run(argument);
  } catch (error: unknown) {
    console.error(error instanceof Error ? error.message : fallbackError);
    process.exitCode = 1;
  }
}
