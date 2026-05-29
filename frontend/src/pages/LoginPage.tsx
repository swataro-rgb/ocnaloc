import React, { useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import './LoginPage.css'

export default function LoginPage() {
  const { login } = useAuth()
  const [email, setEmail]         = useState('')
  const [password, setPassword]   = useState('')
  const [error, setError]         = useState('')
  const [loading, setLoading]     = useState(false)
  const [logoFailed, setLogoFailed] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email || !password) { setError('Preencha e-mail e senha'); return }
    setError('')
    setLoading(true)
    try {
      await login(email, password)
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'E-mail ou senha incorretos')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-bg">
      <div className="login-card">
        {/* Logo */}
        <div className="login-logo">
          {!logoFailed && (
            <img
              src="/logo.png"
              alt="Ocean Tech Group"
              className="login-logo-img"
              onError={() => setLogoFailed(true)}
            />
          )}
          {logoFailed && (
            <svg width="210" height="182" viewBox="0 0 210 182" fill="none" xmlns="http://www.w3.org/2000/svg">
              {/* Gray wave — back, tilted clockwise */}
              <g transform="rotate(20, 105, 56)">
                <ellipse cx="105" cy="56" rx="94" ry="26" stroke="#8C9BAA" strokeWidth="6" fill="none" strokeLinecap="round"/>
              </g>
              {/* Teal/cyan wave — middle, nearly horizontal */}
              <g transform="rotate(-3, 105, 56)">
                <ellipse cx="105" cy="56" rx="90" ry="23" stroke="#00BFD8" strokeWidth="6" fill="none" strokeLinecap="round"/>
              </g>
              {/* Blue wave — front, tilted counter-clockwise */}
              <g transform="rotate(-24, 105, 56)">
                <ellipse cx="105" cy="56" rx="94" ry="26" stroke="#1565C0" strokeWidth="8" fill="none" strokeLinecap="round"/>
              </g>
              {/* "ocean" — bold white, very large */}
              <text
                x="105" y="130"
                textAnchor="middle"
                fontFamily="'Inter','Helvetica Neue',Arial,sans-serif"
                fontWeight="900"
                fontSize="52"
                fill="white"
              >ocean</text>
              {/* "TECH GROUP" — cyan, wide spacing */}
              <text
                x="108" y="158"
                textAnchor="middle"
                fontFamily="'Inter','Helvetica Neue',Arial,sans-serif"
                fontWeight="600"
                fontSize="13"
                fill="#00BFD8"
                letterSpacing="4"
              >TECH GROUP</text>
            </svg>
          )}
        </div>

        <p className="login-title">OceanIA</p>

        <form className="login-form" onSubmit={handleSubmit}>
          <div className="login-field">
            <label>E-mail</label>
            <input
              type="email"
              placeholder="seu@email.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
              autoFocus
              autoComplete="email"
            />
          </div>

          <div className="login-field">
            <label>Senha</label>
            <input
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={e => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </div>

          {error && <p className="login-error">{error}</p>}

          <button type="submit" className="login-btn" disabled={loading}>
            {loading ? 'Entrando…' : 'Entrar'}
          </button>
        </form>

        <p className="login-footer">Ocean Tech Group © 2026 — Uso interno</p>
      </div>
    </div>
  )
}
