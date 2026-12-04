import fs from "node:fs";

/**
 * Antigravity PreToolUse guard for `run_command`.
 * Blocks catastrophic / secret-exfiltrating commands and requires explicit human
 * confirmation for any file deletion commands outside the Docker sandbox.
 */

const HARD_DENY_PATTERNS = [
  {
    pattern: /\brm\s+(-[a-zA-Z]*[rf][a-zA-Z]*\s+)*(\/|~|\$HOME|\.\.|\.git\b|\.env\b)/i,
    reason: "Blocked recursive/forced deletion of root, parent, .git, or .env.",
  },
  {
    pattern: /\b(Remove-Item|ri|del|erase|rd|rmdir)\b[^\n;]*(\.git\b|\.env\b|C:\\|\/workspace\b|\*)/i,
    reason: "Blocked destructive deletion targeting protected paths or wildcards.",
  },
  {
    pattern: /\bgit\s+(push\s+(--force|-f)|reset\s+--hard|clean\s+-[a-zA-Z]*f)/i,
    reason: "Blocked destructive Git history/worktree command (force push, hard reset, clean -f).",
  },
  {
    pattern: /\b(DROP\s+(DATABASE|SCHEMA|TABLE)|TRUNCATE\s+TABLE)\b/i,
    reason: "Blocked destructive SQL DDL/TRUNCATE command.",
  },
  {
    pattern: /\b(cat|type|Get-Content|gc|more|less|head|tail)\s+["']?(\.\/)?\.env(\.local|\.production)?["']?\b/i,
    reason: "Blocked reading .env secrets via shell command.",
  },
  {
    pattern: /\b(curl|wget|Invoke-WebRequest|iwr)\b[^\n]*\|\s*(sh|bash|pwsh|powershell|iex)\b/i,
    reason: "Blocked remote pipe-to-shell execution.",
  },
];

const ASK_PATTERNS = [
  {
    pattern: /(^|[;&|\s])(rm|rmdir|unlink|shred|del|erase|rd|Remove-Item|ri)\b/i,
    reason: "File deletion command detected. Approve explicitly or run inside the Docker sandbox.",
  },
];

function respond(decision, reason) {
  const payload = reason ? { decision, reason } : { decision };
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

try {
  const raw = fs.readFileSync(0, "utf8");
  const input = JSON.parse(raw);
  const cmd = input?.toolCall?.args?.CommandLine ?? "";

  for (const rule of HARD_DENY_PATTERNS) {
    if (rule.pattern.test(cmd)) {
      respond("deny", `[enjap-guard] ${rule.reason}`);
      process.exit(0);
    }
  }

  for (const rule of ASK_PATTERNS) {
    if (rule.pattern.test(cmd)) {
      respond("force_ask", `[enjap-guard] ${rule.reason}`);
      process.exit(0);
    }
  }

  respond("allow");
} catch (err) {
  respond("force_ask", `[enjap-guard] Failed to parse command hook input: ${err?.message ?? err}`);
}
