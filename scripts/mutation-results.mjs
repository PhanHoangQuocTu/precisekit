export function mutate(source, { target, replacement }) {
  const index = source.indexOf(target);
  if (!target || index < 0 || source.indexOf(target, index + 1) >= 0 || replacement === target) return undefined;
  return source.slice(0, index) + replacement + source.slice(index + target.length);
}

export function classify(run, expectedSuites = 1) {
  if (run.error?.code === "ETIMEDOUT") return "TIMEOUT";
  if (run.error || run.signal || run.status == null) return "INFRA_ERROR";
  const output = [run.stdout, run.stderr].join("\n");
  if (/Cannot find (?:module|package)|MODULE_NOT_FOUND|ENOENT|EACCES/i.test(output)) return "INFRA_ERROR";
  if (/SyntaxError|Transform failed|TS\d{4}:|unexpected token/i.test(output)) return "INVALID_BUILD";
  if (/No tests found/.test(output)) return "NO_TESTS_EXECUTED";
  if (run.status !== 0 && run.status !== 1) return "UNKNOWN_FAILURE";

  if (typeof run.stdout !== "string") return "UNKNOWN_FAILURE";
  if (run.stdout.startsWith("TAP version")) {
    const count = Number(output.match(/^# tests (\d+)/m)?.[1]);
    const failed = Number(output.match(/^# fail (\d+)/m)?.[1]);
    if (!count) return count === 0 ? "NO_TESTS_EXECUTED" : "UNKNOWN_FAILURE";
    const passed = Number(output.match(/^# pass (\d+)/m)?.[1]);
    if (passed === 0 && failed === 0) return "NO_TESTS_EXECUTED";
    if (!run.status && failed === 0 && passed > 0) return "SURVIVED";
    const assertions = output.match(/^\s*code: 'ERR_ASSERTION'$/gm) ?? [];
    return run.status === 1 && failed > 0 && assertions.length === failed ? "KILLED" : "UNKNOWN_FAILURE";
  }

  let report;
  try {
    report = JSON.parse(run.stdout);
  } catch {
    return "UNKNOWN_FAILURE";
  }
  if (!Array.isArray(report?.testResults) && !report?.numRuntimeErrorTestSuites) return "UNKNOWN_FAILURE";
  if (report.numRuntimeErrorTestSuites) return "INFRA_ERROR";
  if (report.testResults?.length !== expectedSuites ||
    report.testResults.some(suite => !suite.assertionResults?.some(t => ["passed", "failed"].includes(t.status)))) {
    return "NO_TESTS_EXECUTED";
  }
  const failures = report.testResults.flatMap(s => s.assertionResults.filter(t => t.status === "failed"));
  if (!run.status && report.success && report.numPassedTests > 0 && !failures.length) return "SURVIVED";
  if (run.status === 1 && failures.length && failures.length === report.numFailedTests &&
    failures.every(t => t.failureMessages.some(text => /expect\(|HANG DETECTED|Lost wake-up|mismatch/i.test(text)))) return "KILLED";
  return "UNKNOWN_FAILURE";
}
