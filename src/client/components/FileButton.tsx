import { useRef, type ReactNode } from 'react';

interface Props {
  className?: string;
  /** The file types to offer. */
  accept?: string;
  onFile: (file: File) => void;
  children: ReactNode;
}

/** A button that opens the file picker for a JSON file, or other types in `accept`. */
export function FileButton({
  className = 'btn btn-secondary',
  accept = '.json,application/json',
  onFile,
  children,
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button className={className} onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        data-testid="file-input"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = ''; // Lets the same file be chosen again.
          if (file) onFile(file);
        }}
      />
    </>
  );
}
