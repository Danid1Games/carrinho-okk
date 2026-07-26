import { useEffect, useRef, useState } from "react";
import type { IScannerControls } from "@zxing/browser";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Barcode, CameraOff, Keyboard, Loader2 } from "lucide-react";

// A BarcodeDetector ainda não faz parte do lib DOM do TypeScript.
type DetectedBarcode = { rawValue: string };
type BarcodeDetectorLike = {
  detect: (source: CanvasImageSource) => Promise<DetectedBarcode[]>;
};
type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

const FORMATOS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf"];

function getDetectorCtor(): BarcodeDetectorCtor | null {
  if (typeof window === "undefined") return null;
  const ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  return ctor ?? null;
}

/**
 * Lê código de barras pela câmera traseira.
 *
 * Dois motores, porque a API nativa do navegador só existe no Android, no
 * ChromeOS e no macOS — no Windows, no Firefox e no iPhone ela não existe:
 *  1. BarcodeDetector nativa, quando houver (rápida, nada para baixar);
 *  2. ZXing em JavaScript, carregada sob demanda, que funciona em todos.
 * Digitar o código na mão continua disponível a qualquer momento.
 */
export function ScannerCodigoBarras({
  open,
  onOpenChange,
  onDetectado,
  titulo = "Ler código de barras",
  descricao = "Aponte a câmera para o código do produto.",
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onDetectado: (codigo: string) => void;
  titulo?: string;
  descricao?: string;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [manual, setManual] = useState("");
  const [modoManual, setModoManual] = useState(false);
  const [preparando, setPreparando] = useState(false);

  // onDetectado em ref: evita reiniciar a câmera a cada render do pai.
  const onDetectadoRef = useRef(onDetectado);
  useEffect(() => {
    onDetectadoRef.current = onDetectado;
  }, [onDetectado]);

  useEffect(() => {
    if (!open) {
      setModoManual(false);
      setErro(null);
      return;
    }
    if (modoManual) return;

    let cancelado = false;
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    let controles: IScannerControls | null = null;
    const video = videoRef.current;

    function concluir(codigo: string) {
      if (cancelado) return;
      cancelado = true;
      navigator.vibrate?.(60);
      onDetectadoRef.current(codigo);
      onOpenChange(false);
    }

    async function iniciar() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setErro("Este navegador não dá acesso à câmera.");
        setModoManual(true);
        return;
      }

      setPreparando(true);
      setErro(null);
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
      } catch (e) {
        const nome = (e as DOMException)?.name;
        if (nome === "NotAllowedError") {
          setErro("Permissão de câmera negada. Libere o acesso e tente de novo.");
        } else if (nome === "NotFoundError" || nome === "OverconstrainedError") {
          setErro("Nenhuma câmera encontrada neste aparelho.");
        } else {
          setErro("Não deu para abrir a câmera. Em celular, o site precisa estar em HTTPS.");
        }
        setModoManual(true);
        setPreparando(false);
        return;
      }

      const alvo = video ?? videoRef.current;
      if (cancelado || !alvo) {
        stream.getTracks().forEach((t) => t.stop());
        setPreparando(false);
        return;
      }

      const Ctor = getDetectorCtor();

      if (Ctor) {
        // Caminho nativo (Android, ChromeOS, macOS).
        const detector = new Ctor({ formats: FORMATOS });
        alvo.srcObject = stream;
        await alvo.play();
        setPreparando(false);
        timer = window.setInterval(async () => {
          if (alvo.readyState < 2) return;
          try {
            const codigos = await detector.detect(alvo);
            const codigo = codigos[0]?.rawValue?.trim();
            if (codigo) {
              window.clearInterval(timer);
              concluir(codigo);
            }
          } catch {
            // Frame ruim: tenta no próximo ciclo.
          }
        }, 300);
        return;
      }

      // Caminho universal: baixa o decodificador só quando precisa dele.
      function falhar(mensagem: string, causa: unknown) {
        // O motivo real vai para o console: a mensagem na tela é curta demais
        // para diagnosticar.
        console.error("[scanner]", mensagem, causa);
        setErro(mensagem);
        setModoManual(true);
        setPreparando(false);
        stream?.getTracks().forEach((t) => t.stop());
      }

      let Leitor: typeof import("@zxing/browser").BrowserMultiFormatOneDReader;
      try {
        Leitor = (await import("@zxing/browser")).BrowserMultiFormatOneDReader;
      } catch (e) {
        falhar(
          "Não foi possível baixar o leitor. Verifique a conexão — em desenvolvimento, reinicie o servidor.",
          e,
        );
        return;
      }
      if (cancelado) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      try {
        const leitor = new Leitor(undefined, { delayBetweenScanAttempts: 150 });
        controles = await leitor.decodeFromStream(stream, alvo, (resultado, _erro, ctrl) => {
          if (!resultado || cancelado) return;
          const codigo = resultado.getText()?.trim();
          if (!codigo) return;
          ctrl?.stop();
          concluir(codigo);
        });
        setPreparando(false);
      } catch (e) {
        falhar("A câmera abriu, mas a leitura não iniciou. Digite o código.", e);
      }
    }

    iniciar();

    return () => {
      cancelado = true;
      if (timer) window.clearInterval(timer);
      controles?.stop();
      if (video) video.srcObject = null;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [open, modoManual, onOpenChange]);

  function enviarManual(e: React.FormEvent) {
    e.preventDefault();
    const codigo = manual.trim();
    if (!codigo) return;
    onDetectado(codigo);
    setManual("");
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>
            {modoManual ? "Digite os números que aparecem sob as barras." : descricao}
          </DialogDescription>
        </DialogHeader>

        {!modoManual && (
          <>
            <div className="relative overflow-hidden rounded-xl bg-black">
              <video
                ref={videoRef}
                className="aspect-[4/3] w-full object-cover"
                playsInline
                muted
              />
              <div className="pointer-events-none absolute inset-0 grid place-items-center">
                {preparando ? (
                  <Loader2 className="h-8 w-8 animate-spin text-white/90" />
                ) : (
                  <div className="h-24 w-4/5 rounded-lg border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
                )}
              </div>
            </div>
            <Button
              variant="ghost"
              size="lg"
              onClick={() => setModoManual(true)}
              className="w-full"
            >
              <Keyboard className="mr-2 h-4 w-4" />
              Digitar o código
            </Button>
          </>
        )}

        {modoManual && (
          <div className="space-y-3">
            {erro && (
              <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-3">
                <CameraOff className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">{erro}</p>
              </div>
            )}
            <form onSubmit={enviarManual} className="space-y-2">
              <Label htmlFor="sc-manual">Código de barras</Label>
              <div className="flex gap-2">
                <Input
                  id="sc-manual"
                  value={manual}
                  onChange={(e) => setManual(e.target.value)}
                  placeholder="Ex.: 7891000053508"
                  className="h-12"
                  inputMode="numeric"
                  autoFocus
                  maxLength={64}
                />
                <Button type="submit" size="lg" disabled={!manual.trim()}>
                  <Barcode className="mr-2 h-4 w-4" />
                  Usar
                </Button>
              </div>
            </form>
            {/* Sempre disponível: um erro de câmera não pode prender
                o usuário na digitação. */}
            <Button
              variant="ghost"
              size="lg"
              onClick={() => {
                setErro(null);
                setModoManual(false);
              }}
              className="w-full"
            >
              {erro ? "Tentar a câmera de novo" : "Voltar para a câmera"}
            </Button>
          </div>
        )}

        <Button variant="outline" size="lg" onClick={() => onOpenChange(false)}>
          Cancelar
        </Button>
      </DialogContent>
    </Dialog>
  );
}
