import React from 'react';
import { safeSessionRemove } from '../storage';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  scope?: string;
  onResetHome?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const msg = error instanceof Error ? error.message : String(error || '未知渲染错误');
    return { hasError: true, errorMessage: msg };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error(`[ErrorBoundary:${this.props.scope ?? 'app'}]`, error, info.componentStack);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  private handleResetHome = () => {
    safeSessionRemove('tankwar_session');
    this.setState({ hasError: false, errorMessage: '' });
    if (this.props.onResetHome) {
      this.props.onResetHome();
      return;
    }
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('room');
      window.location.href = url.toString();
    } catch {
      window.location.reload();
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="error-boundary-shell" role="alert">
        <div className="error-boundary-card">
          <div className="error-boundary-kicker">SYSTEM RECOVERY · 视图异常拦截</div>
          <h2 className="error-boundary-title">界面渲染出现意外中断</h2>
          <p className="error-boundary-desc">
            已安全隔离故障模块，避免整页卡死。你可以先尝试原位恢复，或重新加载以无缝重连当前房间。
          </p>
          {this.state.errorMessage && (
            <pre className="error-boundary-detail">{this.state.errorMessage}</pre>
          )}
          <div className="error-boundary-actions">
            <button type="button" className="btn btn-primary" onClick={this.handleRetry}>
              尝试原位恢复
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => window.location.reload()}
            >
              刷新重连
            </button>
            <button type="button" className="btn btn-secondary" onClick={this.handleResetHome}>
              清空会话回首页
            </button>
          </div>
        </div>
      </div>
    );
  }
}
