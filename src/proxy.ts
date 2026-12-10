import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

// Unica rotta con credenziali proprie (Bearer TWENTY_REVIEW_TOKEN, vedi il suo route.ts).
// Basic Auth e Bearer usano lo stesso header: chiedere qui anche la password la romperebbe.
const OWN_AUTH = /^\/api\/places\/[^/]+\/crm\/?$/;

const digest = (value: string) => createHash("sha256").update(value).digest();

function validCredentials(header: string | null, username: string, password: string) {
  const encoded = header?.match(/^Basic ([A-Za-z0-9+/=]+)$/i)?.[1];
  if (!encoded) return false;
  const received = Buffer.from(encoded, "base64").toString("utf8");
  return timingSafeEqual(digest(received), digest(`${username}:${password}`));
}

// Senza matcher il proxy gira su ogni richiesta: pagine, API e file statici sono chiusi di default.
export function proxy(request: NextRequest) {
  if (OWN_AUTH.test(request.nextUrl.pathname)) return NextResponse.next();

  const username = process.env.APP_USERNAME;
  const password = process.env.APP_PASSWORD;
  if (!username || !password) {
    // In sviluppo si lavora senza login; in produzione una configurazione mancante chiude tutto.
    if (process.env.NODE_ENV !== "production") return NextResponse.next();
    return new NextResponse("Accesso non configurato: impostare APP_USERNAME e APP_PASSWORD.", { status: 503 });
  }

  if (!validCredentials(request.headers.get("authorization"), username, password)) {
    return new NextResponse("Autenticazione richiesta.", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="Lead Scraper", charset="UTF-8"' },
    });
  }

  // Il browser riallega la password anche alle richieste partite da altri siti (CSRF).
  const readOnly = request.method === "GET" || request.method === "HEAD";
  if (!readOnly && request.headers.get("sec-fetch-site") === "cross-site") {
    return new NextResponse("Richiesta da un altro sito rifiutata.", { status: 403 });
  }

  return NextResponse.next();
}
