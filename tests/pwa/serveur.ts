import { createServer, type Server } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
}
const BASE = '/guide-de-vie/'

/**
 * Serveur statique de test, dans le processus du test, sous /guide-de-vie/ (comme GitHub Pages :
 * pas de repli SPA, 404 hors de la base). Port libre choisi par le système ; `servir(dossier)`
 * change de version (v1 → v2) sans redémarrer, comme un déploiement.
 */
export class Serveur {
  private dossier = ''
  private http?: Server
  url = ''

  async demarrer(dossier: string) {
    this.dossier = dossier
    this.http = createServer((req, res) => {
      void this.repondre(req.url ?? '/', res)
    })
    await new Promise<void>((ok) => this.http!.listen(0, 'localhost', ok))
    const adresse = this.http.address()
    if (adresse === null || typeof adresse === 'string') throw new Error('adresse du serveur inconnue')
    this.url = `http://localhost:${adresse.port}${BASE}`
  }

  servir(dossier: string) {
    this.dossier = dossier
  }

  async arreter() {
    const http = this.http
    this.http = undefined
    if (!http) return
    http.closeAllConnections()
    await new Promise<void>((ok) => http.close(() => ok()))
  }

  private async repondre(brut: string, res: import('node:http').ServerResponse) {
    const chemin = decodeURIComponent(brut.split('?')[0])
    if (!chemin.startsWith(BASE)) {
      res.writeHead(404).end('hors de la base')
      return
    }
    let relatif = chemin.slice(BASE.length)
    if (relatif === '' || relatif.endsWith('/')) relatif += 'index.html'
    relatif = normalize(relatif).replace(/^(\.\.[/\\])+/, '')
    try {
      const corps = await readFile(join(this.dossier, relatif))
      res.writeHead(200, {
        'Content-Type': TYPES[extname(relatif)] ?? 'application/octet-stream',
        'Cache-Control': 'no-cache',
      })
      res.end(corps)
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('introuvable')
    }
  }
}
