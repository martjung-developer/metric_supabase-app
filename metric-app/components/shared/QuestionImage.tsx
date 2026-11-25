'use client'

import { useEffect, useState, type CSSProperties } from 'react'
import { ZoomableImage } from './ZoomableImage'

export function resolveQuestionImageUrl(storedUrl: string): string {
  const marker = '/storage/v1/object/public/'
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, '')
  const markerIndex = storedUrl.indexOf(marker)

  if (markerIndex < 0 || !baseUrl) {
    return storedUrl
  }

  return `${baseUrl}${storedUrl.slice(markerIndex)}`
}

interface QuestionImageProps {
  src: string
  alt: string
  className?: string
  style?: CSSProperties
}

export function QuestionImage({ src, alt, className, style }: QuestionImageProps) {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [src])

  if (failed) {
    return <span role="img" aria-label="Image unavailable">Image unavailable</span>
  }

  return (
    <ZoomableImage
      src={resolveQuestionImageUrl(src)}
      alt={alt}
      className={className}
      style={style}
      onError={() => setFailed(true)}
    />
  )
}
