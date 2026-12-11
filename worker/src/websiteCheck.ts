import { chromium, type Browser } from "playwright";
import { resizeScreenshotForVision, SCREENSHOT_MAX_WIDTH } from "./screenshot";

// Verifica stato del sito web dichiarato (§4: "verifica presenza e stato del sito web").
// Euristica semplice e dichiarata come tale: un sito che non carica o non ha una meta viewport
// (quindi quasi certamente non responsive) è "datato" — non è un giudizio di qualità, solo un
// proxy grezzo per "sito probabilmente abbandonato/vecchio" vs "sito mantenuto". I grandi brand
// con protezioni anti-bot (Cloudflare/Akamai) possono risultare falsamente "datato" se la pagina
// servita al browser headless è una schermata di blocco invece del sito vero — limite noto.
//
// --no-sandbox è necessario perché il container gira come root (Chromium rifiuta il proprio
// sandbox in quelle condizioni) — senza, chromium.launch() falliva sempre e ogni sito veniva
// etichettato "datato" a prescindere, mascherato dal catch generico sotto.

let browserPromise: Promise<Browser> | null = null;

function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = chromium
      .launch({ headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox"] })
      .catch((err) => {
        browserPromise = null; // permette un nuovo tentativo alla prossima chiamata
        throw err;
      });
  }
  return browserPromise;
}

export async function closeBrowser(): Promise<void> {
  if (browserPromise) {
    try {
      const browser = await browserPromise;
      await browser.close();
    } catch {
      // già fallito/chiuso, niente da fare
    }
    browserPromise = null;
  }
}

export interface WebsiteCheckResult {
  status: "outdated" | "ok";
  // Testo visibile della pagina, troncato — riusato per l'analisi AI (evita di ricaricare il
  // sito una seconda volta). Assente se il caricamento è fallito.
  pageText: string | null;
  companyNames: string[];
  // Segnali tecnici REALI (non testo, non un'inferenza del modello) — passati all'analisi AI così
  // "raggiungibilità"/HTTPS/redirect a dominio parcheggiato sono dati osservati, non indovinati
  // da un modello che non può davvero "visitare" nulla (vede solo il testo estratto sotto).
  httpStatus: number | null; // null = richiesta fallita del tutto (DNS, timeout, connessione rifiutata)
  isHttps: boolean | null;
  finalUrl: string | null; // dopo eventuali redirect
  redirectedToDifferentDomain: boolean | null; // es. dominio scaduto parcheggiato altrove
  // Screenshot dell'intera pagina (base64 JPEG, ridimensionato — vedi screenshot.ts), presente
  // solo se richiesto esplicitamente (analisi AI con vision attiva sulla lista) e solo se la
  // cattura riesce. UNA sola immagine per pagina, non una per sezione/scroll.
  screenshotBase64: string | null;
  // Vero solo se la pagina è stata richiesta e non ha risposto (non se è il nostro browser a non partire).
  loadFailed?: boolean;
}

const MAX_PAGE_TEXT_CHARS = 4000;

function sameDomain(a: string, b: string): boolean {
  try {
    const norm = (h: string) => h.replace(/^www\./, "");
    return norm(new URL(a).hostname) === norm(new URL(b).hostname);
  } catch {
    return true; // URL non parsabile: non azzardare un falso "redirect sospetto"
  }
}

export async function checkWebsiteStatus(
  url: string,
  captureScreenshot = false,
): Promise<WebsiteCheckResult> {
  const failed: WebsiteCheckResult = {
    status: "outdated",
    pageText: null,
    companyNames: [],
    httpStatus: null,
    isHttps: null,
    finalUrl: null,
    redirectedToDifferentDomain: null,
    screenshotBase64: null,
  };

  let browser: Browser;
  try {
    browser = await getBrowser();
  } catch (err) {
    console.error("checkWebsiteStatus: impossibile avviare il browser:", err);
    return failed;
  }

  // Viewport stretto: lo screenshot fullPage eredita questa larghezza, così la cattura resta
  // già vicina ai bound di screenshot.ts prima ancora del ridimensionamento.
  const page = await browser.newPage({ viewport: { width: SCREENSHOT_MAX_WIDTH, height: 800 } });
  try {
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15000 });
    const finalUrl = page.url();
    const httpStatus = response?.status() ?? null;
    const isHttps = finalUrl.startsWith("https://");
    const redirectedToDifferentDomain = !sameDomain(url, finalUrl);

    if (!response || !response.ok()) {
      return { ...failed, httpStatus, isHttps, finalUrl, redirectedToDifferentDomain };
    }

    const hasViewportMeta = await page.locator('meta[name="viewport"]').count();
    const pageText = await page
      .evaluate(() => document.body?.innerText ?? "")
      .then((t) => t.replace(/\s+/g, " ").trim().slice(0, MAX_PAGE_TEXT_CHARS))
      .catch(() => null);
    const companyNames = await page.evaluate(() => {
      const candidates: string[] = [];
      const siteName = document.querySelector('meta[property="og:site_name"]')?.getAttribute("content");
      if (siteName) candidates.push(siteName);
      const heading = document.querySelector("h1")?.innerText;
      if (heading) candidates.push(heading);
      for (const script of Array.from(document.querySelectorAll('script[type="application/ld+json"]'))) {
        try {
          const data = JSON.parse(script.textContent ?? "");
          const nodes = Array.isArray(data) ? data : [data, ...(Array.isArray(data?.["@graph"]) ? data["@graph"] : [])];
          for (const node of nodes) {
            const types: unknown[] = [node?.["@type"]].flat();
            if (types.some((type) => ["Organization", "Corporation", "LocalBusiness", "Restaurant", "Store"].includes(String(type)))
              && typeof node.name === "string") candidates.push(node.name);
          }
        } catch {
          // Una pagina può contenere anche markup non valido.
        }
      }
      return candidates.filter((name) => name.length <= 250);
    }).catch(() => []);

    // UN solo screenshot dell'intera pagina (non uno per sezione/scroll) — il costo lo si
    // controlla ridimensionando l'immagine dopo, non facendone di più piccole a pezzi.
    let screenshotBase64: string | null = null;
    if (captureScreenshot) {
      try {
        const buffer = await page.screenshot({ fullPage: true, type: "png", timeout: 15000 });
        screenshotBase64 = await resizeScreenshotForVision(buffer);
      } catch (err) {
        console.error(`checkWebsiteStatus: screenshot fallito per ${url}:`, err);
      }
    }

    return {
      status: hasViewportMeta > 0 ? "ok" : "outdated",
      pageText,
      companyNames,
      httpStatus,
      isHttps,
      finalUrl,
      redirectedToDifferentDomain,
      screenshotBase64,
    };
  } catch (err) {
    console.error(`checkWebsiteStatus: errore caricando ${url}:`, err);
    return { ...failed, loadFailed: true };
  } finally {
    await page.close();
  }
}
