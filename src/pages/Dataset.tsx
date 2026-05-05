import { useState } from "react";
import { useParams, useNavigate } from "react-router";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ArrowLeft, Upload, Save, BarChart3, LineChart, Calculator, FileJson, FileSpreadsheet } from "lucide-react";
import {
  Area,
  ComposedChart,
  CartesianGrid,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export default function Dataset() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const datasetId = Number(id);
  const utils = trpc.useUtils();

  const [smoothParams, setSmoothParams] = useState<{
    datasetId: number;
    degree?: number;
    steps: number;
    method: "polynomial" | "holt";
    alpha?: number;
    beta?: number;
  }>({ datasetId, steps: 10, method: "polynomial" });

  const [importFormat, setImportFormat] = useState<"csv" | "json">("csv");
  const [importOpen, setImportOpen] = useState(false);
  const [fileName, setFileName] = useState("");
  const [fileContent, setFileContent] = useState("");
  const [degreeInput, setDegreeInput] = useState("");
  const [stepsInput, setStepsInput] = useState("10");
  const [methodInput, setMethodInput] = useState<"polynomial" | "holt">("polynomial");
  const [alphaInput, setAlphaInput] = useState("");
  const [betaInput, setBetaInput] = useState("");

  const dataset = trpc.dataset.get.useQuery({ id: datasetId });
  const descriptive = trpc.analysis.descriptive.useQuery({ datasetId });
  const smoothing = trpc.analysis.smoothing.useQuery(smoothParams, {
    enabled: !!dataset.data && dataset.data.data.length > 0,
  });
  const saveForecast = trpc.analysis.saveForecast.useMutation();
  const importMutation = trpc.dataset.importData.useMutation({
    onSuccess: () => {
      utils.dataset.get.invalidate({ id: datasetId });
      utils.analysis.descriptive.invalidate({ datasetId });
      utils.analysis.smoothing.invalidate(smoothParams);
      setFileName("");
      setFileContent("");
      setImportOpen(false);
    },
  });

  const parseCSV = (text: string) => {
    const rows: { timestamp: string; value: number }[] = [];
    const lines = text.trim().split("\n").filter((l) => l.trim());
    for (const line of lines) {
      const parts = line.split(",");
      if (parts.length >= 2) {
        const timestamp = parts[0].trim();
        const value = parseFloat(parts[1].trim());
        if (!isNaN(value) && timestamp) {
          rows.push({ timestamp, value });
        }
      }
    }
    return rows;
  };

  const parseJSON = (text: string) => {
    try {
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((item: any) => item.timestamp && typeof item.value === "number")
        .map((item: any) => ({
          timestamp: String(item.timestamp).trim(),
          value: Number(item.value),
        }));
    } catch {
      return [];
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (ext === "csv") setImportFormat("csv");
    else if (ext === "json") setImportFormat("json");

    const reader = new FileReader();
    reader.onload = (ev) => {
      setFileContent(String(ev.target?.result || ""));
    };
    reader.readAsText(file);
  };

  const handleImport = async () => {
    if (!fileContent) return;
    const rows = importFormat === "csv" ? parseCSV(fileContent) : parseJSON(fileContent);
    if (rows.length > 0) {
      await importMutation.mutateAsync({ datasetId, rows });
    }
  };

  const runSmoothing = () => {
    const degree = degreeInput ? parseInt(degreeInput) : undefined;
    const steps = parseInt(stepsInput) || 10;
    const alpha = alphaInput ? parseFloat(alphaInput) : undefined;
    const beta = betaInput ? parseFloat(betaInput) : undefined;
    setSmoothParams({ datasetId, degree, steps, method: methodInput, alpha, beta });
  };

  const handleSaveForecast = () => {
    if (!smoothing.data || smoothing.data.error || !smoothing.data.forecast) return;
    saveForecast.mutate({
      datasetId,
      method: smoothing.data.method ?? "polynomial",
      degree: smoothing.data.metrics?.degree ?? undefined,
      alpha: smoothing.data.metrics?.alpha ?? undefined,
      beta: smoothing.data.metrics?.beta ?? undefined,
      r2: smoothing.data.metrics?.r2 ?? undefined,
      mae: smoothing.data.metrics?.mae ?? undefined,
      rmse: smoothing.data.metrics?.rmse ?? undefined,
      steps: smoothing.data.forecast.length,
      forecast: smoothing.data.forecast,
    });
  };

  const chartData = (() => {
    if (!dataset.data?.data) return [] as any[];
    const rows: any[] = dataset.data.data.map((d) => ({
      date: new Date(d.timestamp).toLocaleDateString("uk-UA"),
      value: d.value,
    }));
    if (smoothing.data && !smoothing.data.error) {
      smoothing.data.fitted?.forEach((v, i) => {
        if (rows[i]) rows[i].fitted = v;
      });
      smoothing.data.forecast?.forEach((f) => {
        rows.push({
          date: new Date(f.timestamp).toLocaleDateString("uk-UA"),
          value: undefined,
          forecast: f.value,
        });
      });
    }
    return rows;
  })();

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate("/")}>
            <ArrowLeft size={20} />
          </Button>
          <div>
            <h1 className="text-xl font-bold text-slate-800">{dataset.data?.dataset.name || "Набір даних"}</h1>
            <p className="text-sm text-slate-500">{dataset.data?.dataset.description || ""}</p>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        <div className="flex gap-3">
          <Dialog open={importOpen} onOpenChange={setImportOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" className="gap-2">
                <Upload size={16} /> Імпорт даних
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>Імпорт даних</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 mt-2">
                <div className="flex gap-2">
                  <Button
                    variant={importFormat === "csv" ? "default" : "outline"}
                    size="sm"
                    onClick={() => { setImportFormat("csv"); setFileName(""); setFileContent(""); }}
                    className="gap-1"
                  >
                    <FileSpreadsheet size={14} /> CSV
                  </Button>
                  <Button
                    variant={importFormat === "json" ? "default" : "outline"}
                    size="sm"
                    onClick={() => { setImportFormat("json"); setFileName(""); setFileContent(""); }}
                    className="gap-1"
                  >
                    <FileJson size={14} /> JSON
                  </Button>
                </div>

                <div
                  className="border-2 border-dashed border-slate-300 rounded-lg p-8 text-center cursor-pointer hover:border-indigo-400 hover:bg-indigo-50 transition-colors"
                  onClick={() => document.getElementById("file-upload")?.click()}
                >
                  <Upload size={32} className="mx-auto mb-2 text-slate-400" />
                  <p className="text-sm text-slate-600 font-medium">
                    {fileName || `Натисніть або перетягніть ${importFormat.toUpperCase()} файл`}
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    {importFormat === "csv"
                      ? "Формат: timestamp,value (по одному рядку)"
                      : 'Формат: [{"timestamp": "...", "value": N}]'}
                  </p>
                  <input
                    id="file-upload"
                    type="file"
                    accept={importFormat === "csv" ? ".csv" : ".json"}
                    className="hidden"
                    onChange={handleFileChange}
                  />
                </div>

                <Button
                  onClick={handleImport}
                  disabled={!fileContent || importMutation.isPending}
                  className="w-full bg-indigo-600 hover:bg-indigo-700"
                >
                  {importMutation.isPending ? "Імпортування..." : `Імпортувати ${importFormat.toUpperCase()}`}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        {descriptive.data?.stats && (
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {[
              { label: "Кількість", value: descriptive.data.stats.n },
              { label: "Середнє", value: descriptive.data.stats.mean.toFixed(2) },
              { label: "Мінімум", value: descriptive.data.stats.min.toFixed(2) },
              { label: "Максимум", value: descriptive.data.stats.max.toFixed(2) },
              { label: "Дисперсія", value: descriptive.data.stats.variance.toFixed(2) },
              { label: "Стд. відхил.", value: descriptive.data.stats.stdDev.toFixed(2) },
            ].map((s) => (
              <Card key={s.label} className="border-slate-200">
                <CardContent className="p-4 text-center">
                  <p className="text-xs text-slate-500 uppercase">{s.label}</p>
                  <p className="text-lg font-bold text-slate-800">{s.value}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <Tabs defaultValue="chart" className="w-full">
          <TabsList className="bg-white border border-slate-200">
            <TabsTrigger value="chart" className="gap-1"><LineChart size={14} /> Графік</TabsTrigger>
            <TabsTrigger value="forecast" className="gap-1"><BarChart3 size={14} /> Прогноз</TabsTrigger>
            <TabsTrigger value="data" className="gap-1"><Calculator size={14} /> Дані</TabsTrigger>
          </TabsList>

          <TabsContent value="chart" className="mt-4">
            <Card className="border-slate-200">
              <CardHeader>
                <CardTitle className="text-base">Часовий ряд</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={400}>
                  <ComposedChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Legend />
                    <Area type="monotone" dataKey="value" stroke="#6366f1" fill="#c7d2fe" name="Факт" />
                    {smoothing.data && (
                      <Line type="monotone" dataKey="fitted" stroke="#10b981" strokeWidth={2} dot={false} name="Апроксимація" />
                    )}
                    {smoothing.data && (
                      <Line type="monotone" dataKey="forecast" stroke="#f59e0b" strokeWidth={2} strokeDasharray="5 5" name="Прогноз" />
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="forecast" className="mt-4 space-y-4">
            <Card className="border-slate-200">
              <CardHeader>
                <CardTitle className="text-base">Параметри прогнозування</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-3 items-end">
                <div>
                  <label className="text-xs text-slate-500 block mb-1">Метод</label>
                  <select
                    value={methodInput}
                    onChange={(e) => setMethodInput(e.target.value as "polynomial" | "holt")}
                    className="w-40 border rounded px-2 py-2 text-sm"
                  >
                    <option value="polynomial">Поліноміальна регресія</option>
                    <option value="holt">Експ. згладжування Холта</option>
                  </select>
                </div>
                {methodInput === "polynomial" && (
                  <div>
                    <label className="text-xs text-slate-500 block mb-1">Степінь (1-29)</label>
                    <Input
                      placeholder="Авто"
                      value={degreeInput}
                      onChange={(e) => setDegreeInput(e.target.value)}
                      className="w-32"
                    />
                    <p className="text-xs text-slate-400 mt-1">Рекомендовано: 2-5</p>
                  </div>
                )}
                {methodInput === "holt" && (
                  <>
                    <div>
                      <label className="text-xs text-slate-500 block mb-1">Alpha (0-1)</label>
                      <Input
                        placeholder="0.3"
                        value={alphaInput}
                        onChange={(e) => setAlphaInput(e.target.value)}
                        className="w-24"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-slate-500 block mb-1">Beta (0-1)</label>
                      <Input
                        placeholder="0.1"
                        value={betaInput}
                        onChange={(e) => setBetaInput(e.target.value)}
                        className="w-24"
                      />
                    </div>
                  </>
                )}
                <div>
                  <label className="text-xs text-slate-500 block mb-1">Кроків уперед</label>
                  <Input
                    value={stepsInput}
                    onChange={(e) => setStepsInput(e.target.value)}
                    className="w-32"
                  />
                </div>
                <Button onClick={runSmoothing} className="bg-indigo-600 hover:bg-indigo-700">
                  Розрахувати
                </Button>
                {smoothing.data && !smoothing.data.error && (
                  <Button variant="outline" onClick={handleSaveForecast} className="gap-1">
                    <Save size={16} /> Зберегти
                  </Button>
                )}
              </CardContent>
            </Card>

            {smoothing.isLoading && (
              <Card className="border-slate-200">
                <CardContent className="p-8 text-center text-slate-500">Розрахунок...</CardContent>
              </Card>
            )}

            {smoothing.data?.error && (
              <Card className="border-red-200 bg-red-50">
                <CardContent className="p-4 text-red-800 text-sm">
                  <strong>Помилка:</strong> {smoothing.data.error}
                </CardContent>
              </Card>
            )}

            {smoothing.data && !smoothing.data.error && (
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <Card className="border-slate-200">
                  <CardContent className="p-4 text-center">
                    <p className="text-xs text-slate-500 uppercase">Метод</p>
                    <p className="text-lg font-bold text-slate-800">
                      {smoothing.data.method === "holt" ? "Holt" : `Степінь ${smoothing.data.metrics?.degree ?? "—"}`}
                    </p>
                  </CardContent>
                </Card>
                <Card className="border-slate-200">
                  <CardContent className="p-4 text-center">
                    <p className="text-xs text-slate-500 uppercase">R² (test)</p>
                    <p className="text-lg font-bold text-slate-800">{smoothing.data.metrics?.r2?.toFixed(4) ?? "—"}</p>
                  </CardContent>
                </Card>
                <Card className="border-slate-200">
                  <CardContent className="p-4 text-center">
                    <p className="text-xs text-slate-500 uppercase">MAE</p>
                    <p className="text-lg font-bold text-slate-800">{smoothing.data.metrics?.mae?.toFixed(2) ?? "—"}</p>
                  </CardContent>
                </Card>
                <Card className="border-slate-200">
                  <CardContent className="p-4 text-center">
                    <p className="text-xs text-slate-500 uppercase">RMSE</p>
                    <p className="text-lg font-bold text-slate-800">{smoothing.data.metrics?.rmse?.toFixed(2) ?? "—"}</p>
                  </CardContent>
                </Card>
                <Card className="border-slate-200">
                  <CardContent className="p-4 text-center">
                    <p className="text-xs text-slate-500 uppercase">Test split</p>
                    <p className="text-lg font-bold text-slate-800">{smoothing.data.metrics?.testSplit ?? "—"}</p>
                  </CardContent>
                </Card>
              </div>
            )}

            {smoothing.data && !smoothing.data.error && (
              <Card className="border-slate-200">
                <CardHeader>
                  <CardTitle className="text-base">Прогнозні значення</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-100">
                        <tr>
                          <th className="text-left p-2">Дата</th>
                          <th className="text-right p-2">Прогноз</th>
                        </tr>
                      </thead>
                      <tbody>
                        {smoothing.data.forecast?.map((f, i) => (
                          <tr key={i} className="border-b border-slate-100">
                            <td className="p-2">{new Date(f.timestamp).toLocaleDateString("uk-UA")}</td>
                            <td className="p-2 text-right font-mono">{f.value.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="data" className="mt-4">
            <Card className="border-slate-200">
              <CardHeader>
                <CardTitle className="text-base">Таблиця даних</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto max-h-96">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-100 sticky top-0">
                      <tr>
                        <th className="text-left p-2">#</th>
                        <th className="text-left p-2">Дата</th>
                        <th className="text-right p-2">Значення</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dataset.data?.data.map((d, i) => (
                        <tr key={i} className="border-b border-slate-100">
                          <td className="p-2 text-slate-400">{i + 1}</td>
                          <td className="p-2">{new Date(d.timestamp).toLocaleDateString("uk-UA")}</td>
                          <td className="p-2 text-right font-mono">{d.value.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
