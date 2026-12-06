import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

/** Se o app quebrar ao renderizar, mostra o erro na tela em vez de
 * deixar a página preta — sem isso não há como saber o que falhou. */
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { erro: Error | null }> {
  state = { erro: null as Error | null }
  static getDerivedStateFromError(erro: Error) {
    return { erro }
  }
  componentDidCatch(erro: Error, info: React.ErrorInfo) {
    console.error(erro, info)
  }
  render() {
    if (this.state.erro) {
      return (
        <div style={{ background: '#fff', color: '#111', padding: 24, fontFamily: 'sans-serif', minHeight: '100vh' }}>
          <h1 style={{ color: '#b00020' }}>O app encontrou um erro</h1>
          <p style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{String(this.state.erro?.message || this.state.erro)}</p>
          <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 12 }}>{String(this.state.erro?.stack || '')}</pre>
          <button onClick={() => { localStorage.clear(); location.reload() }}>Limpar dados locais e recarregar</button>
        </div>
      )
    }
    return this.props.children
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
)
