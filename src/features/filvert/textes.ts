/** « 9 réponses · 3 « je ne sais pas » » (bilan du fil vert, CA-35). */
export function texteBilan(reponses: number, jsnp: number): string {
  return `${reponses} réponse${reponses > 1 ? 's' : ''} · ${jsnp} « je ne sais pas »`
}
