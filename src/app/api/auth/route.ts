import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  COOKIE_NAME,
  createSessionToken,
  isPasscodeEnabled,
  isRequestAuthenticated,
  verifyPasscode,
} from "@/lib/auth";

const LoginSchema = z.object({
  passcode: z.string(),
});

export async function GET(req: NextRequest) {
  return NextResponse.json({
    passcodeEnabled: isPasscodeEnabled(),
    authenticated: isRequestAuthenticated(req),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { passcode } = LoginSchema.parse(body);

    if (!isPasscodeEnabled()) {
      return NextResponse.json({ ok: true, passcodeEnabled: false });
    }

    if (!verifyPasscode(passcode)) {
      return NextResponse.json(
        { ok: false, error: "Mã PIN không đúng. Thử lại nhé." },
        { status: 401 }
      );
    }

    const token = createSessionToken(process.env.APP_PASSCODE!.trim());
    const response = NextResponse.json({ ok: true, passcodeEnabled: true });
    response.cookies.set(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 30,
      path: "/",
    });
    return response;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Yêu cầu không hợp lệ." },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 0,
    path: "/",
  });
  return response;
}
