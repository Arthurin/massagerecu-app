import { NextRequest, NextResponse } from "next/server";

const NO_INDEX_VALUE = "noindex, nofollow, noarchive";
const BASIC_AUTH_REALM = 'Basic realm="Integration"';
const ENABLE_PREVIEW_BASIC_AUTH =
  process.env.ENABLE_PREVIEW_BASIC_AUTH === "true";

function addNoIndexHeader(response: NextResponse) {
  response.headers.set("X-Robots-Tag", NO_INDEX_VALUE);
  return response;
}

function isProtectedEnvironment() {
  return (
    process.env.VERCEL_ENV === "preview" ||
    process.env.VERCEL_ENV === "development"
  );
}

function isBypassedPath(pathname: string) {
  return (
    pathname.startsWith("/_next/") ||
    pathname === "/favicon.ico" ||
    pathname === "/robots.txt" ||
    pathname === "/sitemap.xml" ||
    pathname === "/api/webhook" ||
    pathname.startsWith("/api/cron/")
  );
}

function isAuthorizedByBasicAuth(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Basic ")) return false;

  const encoded = authHeader.slice("Basic ".length).trim();

  try {
    const decoded = atob(encoded);
    const separator = decoded.indexOf(":");
    if (separator < 0) return false;

    const username = decoded.slice(0, separator);
    const password = decoded.slice(separator + 1);

    return (
      username === process.env.PREVIEW_BASIC_AUTH_USER &&
      password === process.env.PREVIEW_BASIC_AUTH_PASSWORD
    );
  } catch {
    return false;
  }
}

export function middleware(req: NextRequest) {
  if (!ENABLE_PREVIEW_BASIC_AUTH) {
    return NextResponse.next();
  }

  if (!isProtectedEnvironment()) {
    return NextResponse.next();
  }

  const username = process.env.PREVIEW_BASIC_AUTH_USER;
  const password = process.env.PREVIEW_BASIC_AUTH_PASSWORD;

  if (isBypassedPath(req.nextUrl.pathname)) {
    return addNoIndexHeader(NextResponse.next());
  }

  if (!username || !password) {
    return addNoIndexHeader(
      new NextResponse("Preview protection is not configured.", {
        status: 503,
      }),
    );
  }

  if (!isAuthorizedByBasicAuth(req)) {
    return addNoIndexHeader(
      new NextResponse("Authentication required.", {
        status: 401,
        headers: {
          "WWW-Authenticate": BASIC_AUTH_REALM,
        },
      }),
    );
  }

  return addNoIndexHeader(NextResponse.next());
}

export const config = {
  matcher: ["/:path*"],
};
