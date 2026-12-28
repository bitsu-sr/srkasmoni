import { useEffect, useState } from 'react'
import './BankLogo.css'

interface BankLogoProps {
  name: string
  logoUrl?: string | null
  size?: 'sm' | 'md' | 'lg'
}

const BankLogo = ({ name, logoUrl, size = 'md' }: BankLogoProps) => {
  const [imageFailed, setImageFailed] = useState(false)
  const initial = (name.trim().charAt(0) || '?').toUpperCase()
  const showImage = Boolean(logoUrl) && !imageFailed

  useEffect(() => {
    setImageFailed(false)
  }, [logoUrl])

  return (
    <div className={`bank-logo bank-logo-${size}`} aria-hidden="true">
      {showImage ? (
        <img
          src={logoUrl as string}
          alt=""
          onError={() => setImageFailed(true)}
        />
      ) : (
        <span>{initial}</span>
      )}
    </div>
  )
}

export default BankLogo
