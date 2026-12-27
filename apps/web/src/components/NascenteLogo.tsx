export function NascenteLogo({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="10" className="fill-[#1b5e3c] dark:fill-[#247a4f]" />
      <path
        d="M18 7C18 7 11 14.4 11 20.2C11 24.1 14.1 27.2 18 27.2C21.9 27.2 25 24.1 25 20.2C25 14.4 18 7 18 7Z"
        fill="#38BDF8"
        fillOpacity="0.92"
      />
      <path
        d="M18 27.2C18 21.5 20.6 16.7 24.5 14.5C24.8 16.2 25 18.2 25 20.2C25 24.1 21.9 27.2 18 27.2Z"
        fill="#86EFAC"
      />
      <path
        d="M12.5 24.8C14.8 23.6 16.9 23.6 18.8 24.6C20.5 25.5 22.1 25.6 23.8 24.7"
        stroke="#0C4A6E"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
