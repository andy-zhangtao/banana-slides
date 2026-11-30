import React from 'react';
import { useTranslation } from 'react-i18next';

export const Footer: React.FC = () => {
  const currentYear = new Date().getFullYear();
  const { i18n } = useTranslation();

  return (
    <footer className="relative mt-auto w-full px-4 py-6">
      <div className="mx-auto max-w-5xl">
        <div className="flex items-center justify-center text-sm text-gray-500 dark:text-foreground-tertiary">
          <div className="flex items-center gap-1.5">
            <span>© {currentYear}</span>
            <span className="font-medium text-foreground">
              {i18n.language?.startsWith('zh') ? '梦幻 PPT' : 'DreamPPT'}
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
};
