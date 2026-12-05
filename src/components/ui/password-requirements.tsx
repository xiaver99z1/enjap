import { evaluatePasswordRequirements } from "@/lib/validation/auth";

export function PasswordRequirements({ password }: { password: string }) {
  const checks = evaluatePasswordRequirements(password);

  return (
    <ul className="mt-2 space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
      {checks.map((item) => (
        <li
          key={item.id}
          className={`flex items-center gap-2 ${
            item.met ? "text-emerald-700" : "text-slate-500"
          }`}
        >
          <span
            aria-hidden="true"
            className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-full text-[10px] font-bold ${
              item.met
                ? "bg-emerald-600 text-white"
                : "border border-slate-300 bg-white text-slate-400"
            }`}
          >
            {item.met ? "✓" : "·"}
          </span>
          <span>{item.label}</span>
        </li>
      ))}
    </ul>
  );
}
