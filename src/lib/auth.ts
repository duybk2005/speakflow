import { createHmac, timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";

export const COOKIE_NAME = "speakflow_session";

function getConfiguredPasscode(): string {
  return process.env.APP_PASSCODE?.trim() ?? "";
}

export function isPasscodeEnabled(): boolean {
  return getConfiguredPasscode().length > 0;
}

export function createSessionToken(passcode: string): string {
  return createHmac("sha256", passcode).update("speakflow-v1").digest("hex");
}

function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function verifyPasscode(input: string): boolean {
  const configured = getConfiguredPasscode();
  if (!configured) return true;
  return safeEqualString(input.trim(), configured);
}

export function isRequestAuthenticated(req: NextRequest): boolean {
  const configured = getConfiguredPasscode();
  if (!configured) return true;
  const token = req.cookies.get(COOKIE_NAME)?.value;
  if (!token) return false;
  const expected = createSessionToken(configured);
  return safeEqualString(token, expected);
}

export function requireAuth(req: NextRequest): NextResponse | null {
  if (isRequestAuthenticated(req)) return null;
  return NextResponse.json(
    { error: "Unauthorized. Please unlock with your passcode first." },
    { status: 401 }
  );
}
