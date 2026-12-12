import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

interface CenteredAuthShellProps {
  branding: {
    siteName: string;
    logoUrl: string;
  };
  maxWidthClassName?: string;
  footerTo?: "/" | "/admin/login";
  footerLabel?: string;
  children: ReactNode;
}

export function CenteredAuthShell({
  branding,
  maxWidthClassName = "max-w-sm",
  footerTo = "/",
  footerLabel,
  children,
}: CenteredAuthShellProps) {
  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center bg-slate-50 px-4 py-10 text-slate-900">
      <div className={`w-full ${maxWidthClassName} space-y-6`}>
        <div className="flex justify-center">
          <Link to="/" aria-label={branding.siteName}>
            <img
              src={branding.logoUrl}
              alt={branding.siteName}
              className="h-14 w-auto max-w-[240px] object-contain"
            />
          </Link>
        </div>

        {children}

        <div className="text-center">
          <Link
            to={footerTo}
            className="text-xs text-slate-500 hover:text-slate-800"
          >
            ← {footerLabel ?? `Go to ${branding.siteName}`}
          </Link>
        </div>
      </div>
    </div>
  );
}
