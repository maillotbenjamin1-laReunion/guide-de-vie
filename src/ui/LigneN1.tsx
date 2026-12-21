/** Pastille du fil vert (Design D4) : disque vert + « Fil vert : » pour VoiceOver. */
export function Pastille() {
  return (
    <>
      <span className="point" aria-hidden="true" />
      <span className="sr">Fil vert : </span>
    </>
  )
}

/** « ? Je ne sais pas encore » (cercle pointillé). Résumé complet d'une question : `EtatQuestion`. */
export function Jsnp() {
  return (
    <span className="jsnp">
      <span className="pt-jsnp" aria-hidden="true">
        ?
      </span>
      Je ne sais pas encore
    </span>
  )
}
