import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'
import { db } from './db/schema'
import { CLE_BROUILLON } from './features/accueil/brouillon'

async function viderBase() {
  await db.open()
  await Promise.all(db.tables.map((t) => t.clear()))
}

beforeEach(async () => {
  window.location.hash = ''
  await viderBase()
})
afterEach(() => {
  window.location.hash = ''
})

async function demarrer() {
  const u = userEvent.setup()
  render(<App />)
  await screen.findByRole('heading', { level: 1, name: 'Guide de vie' })
  return u
}

const champ = () => screen.getByRole('textbox', { name: 'Noter une idée ou une question' })

describe('démarrage', () => {
  it("IndexedDB inaccessible : écran d'erreur, jamais l'Accueil vide ; « Réessayer » relance l'ouverture", async () => {
    const u = userEvent.setup()
    const err = Object.assign(new Error('refus'), { name: 'SecurityError' })
    const ouvrir = vi.fn().mockRejectedValueOnce(err).mockResolvedValueOnce(undefined)
    render(<App ouvrir={ouvrir} />)
    expect(await screen.findByRole('heading', { name: "Impossible d'ouvrir tes données sur cet appareil" })).toBeInTheDocument()
    expect(screen.getByText(/navigation privée/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Guide de vie' })).not.toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Navigation principale' })).not.toBeInTheDocument()

    await u.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByRole('heading', { name: 'Guide de vie' })).toBeInTheDocument()
    expect(ouvrir).toHaveBeenCalledTimes(2)
  })

  it('affiche les 4 onglets, Accueil actif', async () => {
    await demarrer()
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' })
    const onglets = within(nav).getAllByRole('button')
    expect(onglets.map((b) => b.textContent)).toEqual(['Accueil', 'Fil vert', 'Astuces', 'Chercher'])
    expect(within(nav).getByRole('button', { name: 'Accueil' })).toHaveAttribute('aria-current', 'page')
  })
})

describe('saisie express', () => {
  it('champ natif adapté à la dictée, sans autofocus', async () => {
    await demarrer()
    const c = champ()
    expect(c.tagName).toBe('TEXTAREA')
    expect(c).toHaveAttribute('lang', 'fr')
    expect(c).toHaveAttribute('enterkeyhint', 'done')
    expect(c).not.toHaveFocus()
  })

  it('Entrée enregistre l’idée, vide le champ, garde le focus et confirme', async () => {
    const u = await demarrer()
    await u.click(champ())
    await u.keyboard('Le hasard existe-t-il ?{Enter}')
    expect(await screen.findByText('Ajoutée dans « Idées à trier »')).toBeInTheDocument()
    expect(champ()).toHaveValue('')
    expect(champ()).toHaveFocus()
    const idees = await db.idees.toArray()
    expect(idees).toHaveLength(1)
    expect(idees[0]).toMatchObject({ texte: 'Le hasard existe-t-il ?' })
    expect(idees[0].creeLe).toBeTruthy()
    expect(await screen.findByText('Idées à trier (1)')).toBeInTheDocument()
    expect(screen.getByText(/« Le hasard existe-t-il \? » · aujourd'hui/)).toBeInTheDocument()
  })

  it('le bouton « Ajouter » enregistre aussi', async () => {
    const u = await demarrer()
    await u.type(champ(), 'Une idée')
    await u.click(screen.getByRole('button', { name: 'Ajouter' }))
    await waitFor(async () => expect(await db.idees.count()).toBe(1))
  })

  it('Maj+Entrée fait un retour à la ligne sans enregistrer', async () => {
    const u = await demarrer()
    await u.click(champ())
    await u.keyboard('ligne 1{Shift>}{Enter}{/Shift}ligne 2')
    expect(champ()).toHaveValue('ligne 1\nligne 2')
    expect(await db.idees.count()).toBe(0)
  })

  it('champ vide : rien n’est enregistré, message et focus dans le champ', async () => {
    const u = await demarrer()
    await u.click(champ())
    await u.keyboard('   {Enter}')
    expect(await screen.findByText("Écris d'abord une idée")).toBeInTheDocument()
    expect(champ()).toHaveFocus()
    expect(await db.idees.count()).toBe(0)
  })

  it("échec d'écriture : message d'erreur, texte conservé", async () => {
    const u = await demarrer()
    // Simule un refus d'écriture de la base (quota, disque…) pour une seule tentative.
    let refuser = true
    const refus = function () {
      if (refuser) {
        refuser = false
        throw new Error('disque plein')
      }
    }
    db.idees.hook('creating', refus)
    await u.click(champ())
    await u.keyboard('À garder{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('Pas enregistré. Réessaie.')
    expect(champ()).toHaveValue('À garder')
    // Deuxième essai : ça passe, le message disparaît.
    await u.keyboard('{Enter}')
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(await db.idees.count()).toBe(1)
    db.idees.hook('creating').unsubscribe(refus)
  })
})

describe('saisie express : dictée et rechargement', () => {
  it('la dictée continue pendant l’enregistrement : le champ n’est pas vidé, rien n’est perdu', async () => {
    const u = await demarrer()
    // Pendant l'écriture en base, la dictée iOS ajoute encore des mots dans le champ.
    const dictee = function () {
      fireEvent.change(champ(), { target: { value: 'Première idée et la suite dictée' } })
    }
    db.idees.hook('creating', dictee)
    try {
      await u.click(champ())
      await u.keyboard('Première idée{Enter}')
      expect(await screen.findByText('Ajoutée dans « Idées à trier »')).toBeInTheDocument()
    } finally {
      db.idees.hook('creating').unsubscribe(dictee)
    }
    expect(champ()).toHaveValue('Première idée et la suite dictée')
    const idees = await db.idees.toArray()
    expect(idees.map((i) => i.texte)).toEqual(['Première idée'])
  })

  it('le brouillon survit au rechargement (« Mettre à jour »), puis disparaît une fois enregistré', async () => {
    const u = await demarrer()
    await u.click(champ())
    await u.keyboard('Pas encore fini{Shift>}{Enter}{/Shift}deuxième ligne')
    expect(sessionStorage.getItem(CLE_BROUILLON)).toBe('Pas encore fini\ndeuxième ligne')

    // Rechargement : nouveau montage, même onglet.
    cleanup()
    await demarrer()
    expect(champ()).toHaveValue('Pas encore fini\ndeuxième ligne')
    expect(champ()).not.toHaveFocus()

    const u2 = userEvent.setup()
    await u2.click(champ())
    await u2.keyboard('{Enter}')
    expect(await screen.findByText('Ajoutée dans « Idées à trier »')).toBeInTheDocument()
    expect(sessionStorage.getItem(CLE_BROUILLON)).toBeNull()
    cleanup()
    await demarrer()
    expect(champ()).toHaveValue('')
  })

  it('le brouillon est déjà effacé quand « Ajoutée » s\'affiche (cause du test instable ci-dessus)', async () => {
    const u = await demarrer()
    await u.click(champ())
    await u.keyboard('abc')
    const toast = document.querySelector('.toast')!
    // Lu au moment exact où le toast apparaît (avant que React exécute ses effets différés).
    const brouillonVu = new Promise<string | null>((resoudre) => {
      const mo = new MutationObserver(() => {
        if (!toast.textContent?.includes('Ajoutée')) return
        mo.disconnect()
        resoudre(sessionStorage.getItem(CLE_BROUILLON))
      })
      mo.observe(toast, { childList: true, subtree: true, characterData: true })
    })
    await u.keyboard('{Enter}')
    expect(await brouillonVu).toBeNull()
  })

  it('stockage de session indisponible : la saisie marche quand même', async () => {
    const lire = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    const ecrireStockage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    try {
      const u = await demarrer()
      await u.click(champ())
      await u.keyboard('Malgré tout{Enter}')
      expect(await screen.findByText('Ajoutée dans « Idées à trier »')).toBeInTheDocument()
      expect(await db.idees.count()).toBe(1)
    } finally {
      lire.mockRestore()
      ecrireStockage.mockRestore()
    }
  })
})

describe('idées à trier', () => {
  async function ouvrirIdees(...textes: string[]) {
    const u = await demarrer()
    for (const t of textes) {
      await u.click(champ())
      await u.keyboard(`${t}{Enter}`)
      await screen.findByText(`Idées à trier (${textes.indexOf(t) + 1})`)
    }
    await u.click(screen.getByRole('button', { name: /^Idées à trier/ }))
    await screen.findByRole('heading', { level: 1, name: `Idées à trier (${textes.length})` })
    return u
  }

  it('liste vide : message d’aide', async () => {
    const u = await demarrer()
    await u.click(screen.getByRole('button', { name: /^Idées à trier \(0\)/ }))
    expect(await screen.findByText("Rien à trier. Les idées notées sur l'Accueil arrivent ici.")).toBeInTheDocument()
  })

  it('liste les idées, la plus récente en premier, avec le bouton retour vers l’Accueil', async () => {
    const u = await ouvrirIdees('première', 'deuxième')
    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('« deuxième »')
    expect(items[1]).toHaveTextContent('« première »')
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()

    await u.click(screen.getByRole('button', { name: 'Retour : Accueil' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Guide de vie' })).toBeInTheDocument()
  })

  it('« ⋯ » → Modifier : nouvelle version du texte enregistrée', async () => {
    const u = await ouvrirIdees('avant')
    await u.click(screen.getByRole('button', { name: 'Autres actions pour « avant »' }))
    const menu = await screen.findByRole('dialog', { name: 'Cette idée' })
    await u.click(within(menu).getByRole('button', { name: 'Modifier' }))
    const form = await screen.findByRole('dialog', { name: "Modifier l'idée" })
    const c = within(form).getByRole('textbox', { name: 'Idée' })
    expect(c).toHaveFocus()
    await u.clear(c)
    await u.type(c, 'après')
    await u.click(within(form).getByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByText('« après »')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const [i] = await db.idees.toArray()
    expect(i.texte).toBe('après')
  })

  it('Modifier : la feuille devient bloquante dès que le texte change (Échap ni voile ne ferment)', async () => {
    const u = await ouvrirIdees('original')
    await u.click(screen.getByRole('button', { name: /^Autres actions/ }))
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Modifier' }))
    const form = await screen.findByRole('dialog', { name: "Modifier l'idée" })
    const c = within(form).getByRole('textbox', { name: 'Idée' })
    await u.type(c, ' modifié')
    await u.keyboard('{Escape}')
    await u.click(form.parentElement!)
    expect(screen.getByRole('dialog', { name: "Modifier l'idée" })).toBeInTheDocument()
    expect(c).toHaveValue('original modifié')

    // Revenu au texte d'origine : plus rien à perdre, Échap ferme.
    await u.clear(c)
    await u.type(c, 'original')
    await u.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect((await db.idees.toArray())[0].texte).toBe('original')
  })

  it('Modifier : « Annuler » ferme toujours, même avec une modification en cours', async () => {
    const u = await ouvrirIdees('original')
    await u.click(screen.getByRole('button', { name: /^Autres actions/ }))
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Modifier' }))
    const form = await screen.findByRole('dialog', { name: "Modifier l'idée" })
    await u.type(within(form).getByRole('textbox', { name: 'Idée' }), ' modifié')
    await u.click(within(form).getByRole('button', { name: 'Annuler' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect((await db.idees.toArray())[0].texte).toBe('original')
  })

  it('Modifier avec un texte vide : « À remplir. », rien n’est changé', async () => {
    const u = await ouvrirIdees('garde-moi')
    await u.click(screen.getByRole('button', { name: /^Autres actions/ }))
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Modifier' }))
    const form = await screen.findByRole('dialog', { name: "Modifier l'idée" })
    const c = within(form).getByRole('textbox', { name: 'Idée' })
    await u.clear(c)
    await u.click(within(form).getByRole('button', { name: 'Enregistrer' }))
    expect(within(form).getByText('À remplir.')).toBeInTheDocument()
    expect(c).toHaveAttribute('aria-invalid', 'true')
    expect(c).toHaveFocus()
    expect((await db.idees.toArray())[0].texte).toBe('garde-moi')
  })

  it('« ⋯ » → Supprimer : l’idée quitte la liste mais reste en base (suppression logique)', async () => {
    const u = await ouvrirIdees('à jeter')
    await u.click(screen.getByRole('button', { name: /^Autres actions/ }))
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Supprimer' }))
    expect(await screen.findByText('Idée supprimée')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 1, name: 'Idées à trier (0)' })).toBeInTheDocument()
    const [i] = await db.idees.toArray()
    expect(i.texte).toBe('à jeter')
    expect(i.supprimeLe).toBeTruthy()
  })

  it('Échap ferme le menu sans rien changer', async () => {
    const u = await ouvrirIdees('reste')
    await u.click(screen.getByRole('button', { name: /^Autres actions/ }))
    await screen.findByRole('dialog')
    await u.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: /^Autres actions/ })).toHaveFocus()
  })
})

describe('onglets', () => {
  it('les onglets s’ouvrent (Fil vert : étape 8), chaque onglet garde sa pile', async () => {
    const u = await demarrer()
    await u.click(screen.getByRole('button', { name: /^Idées à trier/ }))
    await screen.findByRole('heading', { level: 1, name: /^Idées à trier/ })

    await u.click(screen.getByRole('button', { name: 'Fil vert' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Fil vert' })).toBeInTheDocument()
    // Appareil neuf : toutes les grandes questions sont encore ouvertes (« ? »), regroupées (décision de B, CA-32).
    expect(screen.getByRole('button', { name: /^Encore ouvertes \(\d+\)$/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Fil vert' })).toHaveAttribute('aria-current', 'page')

    // Retour sur Accueil : on retrouve « Idées à trier » ; re-toucher Accueil revient à la racine.
    await u.click(screen.getByRole('button', { name: 'Accueil' }))
    expect(await screen.findByRole('heading', { level: 1, name: /^Idées à trier/ })).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Accueil' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Guide de vie' })).toBeInTheDocument()
  })

  it('les données survivent à un nouveau montage (rechargement)', async () => {
    const u = await demarrer()
    await u.click(champ())
    await u.keyboard('persistante{Enter}')
    await screen.findByText('Idées à trier (1)')
    cleanup()
    render(<App />)
    expect(await screen.findByText('Idées à trier (1)')).toBeInTheDocument()
    expect(screen.getByText(/« persistante »/)).toBeInTheDocument()
  })
})
