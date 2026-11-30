import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@/components/ui/card";
import { useT } from "@/hooks/useT";
import { settingsI18n } from "./settingsI18n";
const SCROLL_SHOW_THRESHOLD = 300;

export const SettingsPageFrame: React.FC<{
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
}> = ({ children, title, subtitle }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const t = useT(settingsI18n);
  const [showTop, setShowTop] = useState(false);
  const hasInAppBackHistory =
    typeof window !== "undefined" &&
    typeof window.history.state?.idx === "number"
      ? window.history.state.idx > 0
      : false;
  const canNavigateBack =
    hasInAppBackHistory ||
    Boolean((location.state as { from?: string } | null)?.from);

  const handleBack = () => {
    if (canNavigateBack) {
      navigate(-1);
      return;
    }
    navigate("/");
  };

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > SCROLL_SHOW_THRESHOLD);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="banana-wash min-h-screen">
      <div className="container mx-auto max-w-4xl px-4 py-8">
        <Card>
          <CardHeader className="border-b border-border">
            <div className="flex items-start gap-3">
              <Button variant="outline" size="sm" onClick={handleBack} className="shrink-0">
                <ArrowLeft />
                {t("nav.backToHome")}
              </Button>
              <div className="min-w-0">
                <CardTitle render={<h1 />} className="text-2xl">
                  {title || t("settings.title")}
                </CardTitle>
                <CardDescription className="mt-1">
                  {subtitle || t("settings.subtitle")}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardPanel>
            <div className="space-y-8">{children}</div>
          </CardPanel>
        </Card>
      </div>

      {showTop && (
        <Button
          data-testid="back-to-top-button"
          aria-label="Back to top"
          title="Back to top"
          size="icon"
          className="fixed bottom-6 right-6 z-50 rounded-full shadow-lg"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        >
          <ArrowUp />
        </Button>
      )}
    </div>
  );
};
