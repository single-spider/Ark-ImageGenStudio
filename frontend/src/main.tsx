import React from 'react';
import ReactDOM from 'react-dom/client';
import { MotionConfig } from 'motion/react';
import App from './App';
import { detectBrowserBridge } from './lib/browser-bridge';
import './styles.css';
import './styles/canvas-polish.css';
import './styles/prompt-first.css';
import './styles/material-themes.css';
import './styles/canvas-modes.css';
import 'gridstack/dist/gridstack.min.css';
import './styles/workspace-grid.css';
import './styles/canvas-v2.css';
import './styles/library.css';
import './styles/explore.css';

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 32, color: '#fecaca', background: '#0b0d12', minHeight: '100vh', fontFamily: 'monospace' }}>
          <h2 style={{ margin: '0 0 12px', color: '#f87171' }}>Ark Studio UI Error</h2>
          <pre style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{this.state.error.stack || this.state.error.message}</pre>
        </div>
      );
    }
    return this.props.children;
  }
}

void detectBrowserBridge().then((bridge) => ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <MotionConfig reducedMotion="user">
        <App bridge={bridge}/>
      </MotionConfig>
    </RootErrorBoundary>
  </React.StrictMode>,
));
