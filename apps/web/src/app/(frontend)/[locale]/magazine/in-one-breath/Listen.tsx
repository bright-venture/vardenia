'use client'

import { useEffect, useRef, useState } from 'react'
import styles from './game.module.css'

const messages = {
  en: {
    model: 'German pronunciation',
    take: 'Your recording',
    record: 'Record my voice',
    retry: 'Record again',
    stop: 'Stop recording',
    discard: 'Delete take',
    private: 'Your take stays in this tab.',
    waiting: 'Waiting for microphone access…',
    recording: 'Recording…',
    saving: 'Preparing playback…',
    unsupported: 'Recording needs a microphone and a compatible browser on HTTPS or localhost.',
    denied: 'Allow microphone access in your browser, then try again.',
    missing: 'Connect a microphone and try again.',
    failed: 'This take could not be recorded. Please try again.',
  },
  ar: {
    model: 'اللفظ بالألماني',
    take: 'تسجيلك',
    record: 'سجّل صوتي',
    retry: 'سجّل من جديد',
    stop: 'وقّف التسجيل',
    discard: 'احذف التسجيل',
    private: 'تسجيلك بيضلّ بهالتبويب.',
    waiting: 'بانتظار إذن الميكروفون…',
    recording: 'عم نسجّل…',
    saving: 'عم نحضّر التسجيل لتسمعه…',
    unsupported: 'للتسجيل، افتح الصفحة باتصال آمن وبمتصفّح بيدعم الميكروفون.',
    denied: 'اسمح للمتصفّح يستخدم الميكروفون وجرّب من جديد.',
    missing: 'وصّل ميكروفون وجرّب من جديد.',
    failed: 'ما زبط التسجيل. جرّب مرّة تانية.',
  },
}

type Phase = 'idle' | 'waiting' | 'recording' | 'saving'
type TakeError = 'denied' | 'missing' | 'failed'

function release(stream: MediaStream | undefined) {
  stream?.getTracks().forEach((track) => track.stop())
}

export function Listen({ arabic }: { arabic: boolean }) {
  const words = arabic ? messages.ar : messages.en
  const [supported, setSupported] = useState<boolean | null>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState<TakeError>()
  const [url, setUrl] = useState('')
  const reference = useRef<HTMLAudioElement>(null)
  const playback = useRef<HTMLAudioElement>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const request = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const busy = phase !== 'idle'

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the browser once, after hydration
    setSupported(!!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined')
    function leave() {
      request.current++
      clearTimeout(timer.current)
      const active = recorder.current
      recorder.current = null
      if (active?.state === 'recording') active.stop()
      release(active?.stream)
    }
    function onPageHide() {
      leave()
      setPhase('idle')
      setUrl('')
    }
    window.addEventListener('pagehide', onPageHide)
    return () => {
      window.removeEventListener('pagehide', onPageHide)
      leave()
    }
  }, [])

  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [url])

  function stop() {
    const active = recorder.current
    if (active?.state !== 'recording') return
    setPhase('saving')
    clearTimeout(timer.current)
    active.stop()
    release(active.stream)
  }

  async function record() {
    if (busy) return
    reference.current?.pause()
    playback.current?.pause()
    const id = ++request.current
    setError(undefined)
    setPhase('waiting')
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (id !== request.current) {
        release(stream)
        return
      }
      const active = new MediaRecorder(stream)
      const chunks: Blob[] = []
      recorder.current = active
      active.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data)
      }
      active.onstop = () => {
        release(active.stream)
        if (id !== request.current) return
        recorder.current = null
        clearTimeout(timer.current)
        const audio = new Blob(chunks, { type: active.mimeType || chunks[0]?.type })
        if (audio.size) setUrl(URL.createObjectURL(audio))
        else setError('failed')
        setPhase('idle')
      }
      active.onerror = () => {
        release(active.stream)
        if (id !== request.current) return
        request.current++
        recorder.current = null
        clearTimeout(timer.current)
        setError('failed')
        setPhase('idle')
      }
      active.start()
      setPhase('recording')
      timer.current = setTimeout(stop, 30000)
    } catch (cause) {
      release(stream)
      if (id !== request.current) return
      recorder.current = null
      const name = cause instanceof DOMException ? cause.name : ''
      setError(
        name === 'NotAllowedError' ? 'denied' : name === 'NotFoundError' ? 'missing' : 'failed',
      )
      setPhase('idle')
    }
  }

  return (
    <div className={styles.compare} lang={arabic ? 'ar' : 'en'} dir={arabic ? 'rtl' : 'ltr'}>
      <section aria-labelledby="german-audio">
        <h2 id="german-audio">{words.model}</h2>
        <audio
          ref={reference}
          controls
          inert={busy}
          preload="metadata"
          aria-label={words.model}
          src="/magazine/in-one-breath-de.wav"
          onPlay={() => playback.current?.pause()}
        />
      </section>
      <section aria-labelledby="my-audio">
        <h2 id="my-audio">{words.take}</h2>
        {url && (
          <audio
            ref={playback}
            src={url}
            controls
            inert={busy}
            aria-label={words.take}
            onPlay={() => reference.current?.pause()}
          />
        )}
        {supported && (
          <div className={styles.actions}>
            <button
              type="button"
              disabled={phase === 'waiting' || phase === 'saving'}
              onClick={phase === 'recording' ? stop : record}
            >
              {phase === 'recording' ? words.stop : url ? words.retry : words.record}
            </button>
            {url && !busy && (
              <button
                type="button"
                onClick={() => {
                  setUrl('')
                  setError(undefined)
                }}
              >
                {words.discard}
              </button>
            )}
          </div>
        )}
        <p role="status">
          {supported === false
            ? words.unsupported
            : error
              ? words[error]
              : busy
                ? words[phase]
                : words.private}
        </p>
      </section>
    </div>
  )
}
