/**
 * « 12 réponses · 3 « je ne sais pas » · 9 pas encore répondues » (bilan du fil vert, CA-35, CA-60) :
 * les deux derniers termes sont omis à 0, jamais « N réponses ».
 */
export function texteBilan(reponses: number, jsnp: number, pasRepondues: number): string {
  const termes = [`${reponses} réponse${reponses > 1 ? 's' : ''}`]
  if (jsnp > 0) termes.push(`${jsnp} « je ne sais pas »`)
  if (pasRepondues > 0) termes.push(`${pasRepondues} pas encore répondue${pasRepondues > 1 ? 's' : ''}`)
  return termes.join(' · ')
}
