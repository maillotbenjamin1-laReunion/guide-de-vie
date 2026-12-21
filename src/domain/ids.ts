/**
 * Identifiants. Ne jamais appeler `crypto.randomUUID` directement : il n'existe
 * pas hors contexte sécurisé (HTTP sur l'IP locale pendant le dev sur iPhone).
 */

type CryptoMinimal = {
  randomUUID?: () => string
  getRandomValues?: (tableau: Uint8Array<ArrayBuffer>) => unknown
}

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))

/** UUID v4 formaté à partir de 16 octets aléatoires. */
export function uuidDepuisOctets(o: Uint8Array): string {
  o[6] = (o[6] & 0x0f) | 0x40 // version 4
  o[8] = (o[8] & 0x3f) | 0x80 // variante RFC 4122
  const h = Array.from(o, (b) => HEX[b])
  return `${h.slice(0, 4).join('')}-${h.slice(4, 6).join('')}-${h.slice(6, 8).join('')}-${h.slice(8, 10).join('')}-${h.slice(10, 16).join('')}`
}

/**
 * Nouvel identifiant unique (UUID v4).
 * `crypto.randomUUID` si disponible, sinon `crypto.getRandomValues`
 * (disponible même en HTTP), sinon `Math.random` en dernier recours.
 */
export function nouvelId(c: CryptoMinimal | undefined = globalThis.crypto): string {
  if (c && typeof c.randomUUID === 'function') {
    try {
      return c.randomUUID()
    } catch {
      // Certains navigateurs exposent la fonction mais la refusent hors HTTPS.
    }
  }
  const octets = new Uint8Array(16)
  if (c && typeof c.getRandomValues === 'function') {
    c.getRandomValues(octets)
  } else {
    for (let i = 0; i < 16; i++) octets[i] = Math.floor(Math.random() * 256)
  }
  return uuidDepuisOctets(octets)
}

/* ----- Identifiants déterministes (fusion sans doublon entre appareils) ----- */

/** Rattachement d'une question sous un parent (`'racine'` ou id de réponse). */
export const idRattachement = (parentId: string, questionId: string): string =>
  `${parentId}>${questionId}`

/** Contradiction entre deux réponses, indépendante de l'ordre. */
export const idContradiction = (a: string, b: string): string =>
  a < b ? `${a}~${b}` : `${b}~${a}`

/** Soutien d'une réponse par une astuce. */
export const idSoutien = (astuceId: string, reponseId: string): string =>
  `${astuceId}>${reponseId}`

/** Tag posé sur une question (fonctionnalité 3). Le tag peut contenir `>` : ne jamais redécouper cet id. */
export const idQuestionTag = (tagId: string, questionId: string): string =>
  `${tagId}>${questionId}`
