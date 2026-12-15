import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = ["/login", "/signup", "/auth/callback", "/forgot-password", "/reset-password"];

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({
    request: { headers: request.headers },
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          response.cookies.set({ name, value, ...options });
        },
        remove(name: string, options: CookieOptions) {
          response.cookies.set({ name, value: "", ...options });
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isPublic = PUBLIC_PATHS.some((path) =>
    request.nextUrl.pathname.startsWith(path)
  );

  // API-Routen prüfen die Anmeldung selbst und antworten mit 401-JSON. Ein
  // Redirect auf /login lieferte hier HTML statt eines Fehlers (Client sah
  // "Erfolg" ohne Daten) und sperrte den Preis-Cron aus, der sich per
  // CRON_SECRET statt per Login ausweist.
  const isApi = request.nextUrl.pathname.startsWith("/api/");

  // Nicht eingeloggt und versucht geschützte Seite aufzurufen -> Redirect zu Login
  if (!user && !isPublic && !isApi) {
    const redirectUrl = new URL("/login", request.url);
    // Ziel merken (z. B. Einladungslink /friends?code=…), Login leitet danach dorthin
    const target = request.nextUrl.pathname + request.nextUrl.search;
    if (target !== "/" && target !== "/collection") redirectUrl.searchParams.set("next", target);
    return NextResponse.redirect(redirectUrl);
  }

  // Eingeloggt und versucht Login/Signup aufzurufen -> Redirect zur Sammlung
  if (user && (request.nextUrl.pathname === "/login" || request.nextUrl.pathname === "/signup")) {
    return NextResponse.redirect(new URL("/collection", request.url));
  }

  return response;
}

export const config = {
  matcher: [
    // Ohne Login-Prüfung: ocr/ (Texterkennungs-Dateien), data/ (Namenslisten),
    // scan-data/ und ml/ (Scanner-Datenpaket und Bildmodell, öffentliche Kartendaten), sounds/,
    // App-Manifest, Service Worker und Offline-Seite – sonst bekommt der
    // Browser beim "Zum Home-Bildschirm" eine Weiterleitung statt des Manifests
    // (falsches/kein Symbol, App startet ohne Offline-Unterstützung).
    "/((?!_next/static|_next/image|ocr/|data/|scan-data/|ml/|sounds/|manifest\\.webmanifest|sw\\.js|offline\\.html|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2)$).*)",
  ],
};
