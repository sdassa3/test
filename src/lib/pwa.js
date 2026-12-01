import { useEffect, useState } from 'react'

// Android/Chrome fires `beforeinstallprompt` when the app is installable.
// We stash it and surface our own button — the browser's mini-infobar is easy
// to miss and, once dismissed, never returns.
export function useInstallPrompt() {
  const [deferred, setDeferred] = useState(null)
  const [installed, setInstalled] = useState(false)

  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault()
      setDeferred(e)
    }
    const onInstalled = () => {
      setDeferred(null)
      setInstalled(true)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)

    // Already running as an installed app?
    if (window.matchMedia?.('(display-mode: standalone)').matches) setInstalled(true)

    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const promptInstall = async () => {
    if (!deferred) return false
    deferred.prompt()
    const { outcome } = await deferred.userChoice
    if (outcome === 'accepted') setDeferred(null)
    return outcome === 'accepted'
  }

  return { canInstall: !!deferred, installed, promptInstall }
}

// Manifest shortcuts land on /?action=add or /?action=progress.
export function shortcutTarget() {
  try {
    const action = new URLSearchParams(window.location.search).get('action')
    if (['add', 'progress', 'diary', 'guide', 'settings'].includes(action)) return action
  } catch {
    /* ignore */
  }
  return null
}
