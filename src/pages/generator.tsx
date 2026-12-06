import { useEffect, useState } from "react";
import { Copy, RefreshCw } from "lucide-react";
import { t } from "@/i18n";
import { generatePassword, strength, type GenOptions } from "@/crypto";
import { copySecret, clipboardClears } from "@/clip";
import { Button, Toggle, toast } from "~/components/ui";

export function Generator() {
  const [opts, setOpts] = useState<GenOptions>({ length: 20, lower: true, upper: true, digits: true, symbols: true });
  const [pw, setPw] = useState("");
  const roll = () => setPw(generatePassword(opts));
  useEffect(roll, [opts]);
  const s = strength(pw);

  const set = (patch: Partial<GenOptions>) => setOpts((o) => ({ ...o, ...patch }));

  return (
    <div className="page gen-page">
      <header className="page-head">
        <div className="grow">
          <div className="overline">{t("Generator")}</div>
          <h1 className="title">{t("Strong password")}</h1>
        </div>
      </header>

      <div className="glass gen-card">
        <div className="gen-output mono">{pw}</div>
        <div className="pw-bars big">{[0, 1, 2, 3].map((i) => <span key={i} className={i < s ? `on s${s}` : ""} />)}</div>
        <div className="gen-buttons">
          <Button kind="plain" icon={RefreshCw} onClick={roll}>{t("New")}</Button>
          <Button icon={Copy} onClick={async () => toast((await copySecret(pw)) ? (clipboardClears() ? t("Copied — clears shortly") : t("Copied")) : t("Couldn't copy"))}>{t("Copy")}</Button>
        </div>
      </div>

      <div className="glass gen-opts">
        <div className="gen-length">
          <div className="top"><span>{t("Length")}</span><b className="mono">{opts.length}</b></div>
          <input type="range" min={8} max={40} value={opts.length} onChange={(e) => set({ length: +e.target.value })} />
        </div>
        <div className="gen-toggle"><span>{t("Lowercase")} (a–z)</span><Toggle value={opts.lower} onChange={(lower) => set({ lower })} label="lower" /></div>
        <div className="gen-toggle"><span>{t("Uppercase")} (A–Z)</span><Toggle value={opts.upper} onChange={(upper) => set({ upper })} label="upper" /></div>
        <div className="gen-toggle"><span>{t("Numbers")} (0–9)</span><Toggle value={opts.digits} onChange={(digits) => set({ digits })} label="digits" /></div>
        <div className="gen-toggle"><span>{t("Symbols")} (!@#)</span><Toggle value={opts.symbols} onChange={(symbols) => set({ symbols })} label="symbols" /></div>
      </div>

      <p className="helper" style={{ textAlign: "center" }}>{t("Generated on your computer. Nothing is sent anywhere.")}</p>
    </div>
  );
}
