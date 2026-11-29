import type { ReactElement } from "react";

interface ErrorStateProps {
  message: string;
  onRetry: () => void;
}

/**
 * Accessible error display with a typed message and a retry button.
 * Uses `role="alert"` so screen readers announce it immediately.
 *
 * @param message - Human-readable error description from the API or network
 * @param onRetry - Callback invoked when the user triggers a retry
 * @returns Accessible alert box with retry action
 */
export function ErrorState({ message, onRetry }: ErrorStateProps): ReactElement {
  return (
    <div role="alert" className="flex flex-col items-center gap-4 py-16 text-center">
      <span className="text-5xl" aria-hidden="true">
        ⚠️
      </span>
      <p className="text-sm text-gray-600 max-w-sm leading-relaxed">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="px-5 py-2 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 active:bg-blue-800 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-400 focus:ring-offset-2"
      >
        Try Again
      </button>
    </div>
  );
}
