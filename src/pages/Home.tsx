import { useState } from "react";
import { useNavigate } from "react-router";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, Trash2, TrendingUp, Database } from "lucide-react";

export default function Home() {
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const datasets = trpc.dataset.list.useQuery();
  const createDataset = trpc.dataset.create.useMutation({
    onSuccess: () => utils.dataset.list.invalidate(),
  });
  const deleteDataset = trpc.dataset.delete.useMutation({
    onSuccess: () => utils.dataset.list.invalidate(),
  });

  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [open, setOpen] = useState(false);

  const handleCreate = () => {
    if (!name.trim()) return;
    createDataset.mutate({ name, description: desc || undefined });
    setName("");
    setDesc("");
    setOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-indigo-600 text-white p-2 rounded-lg">
              <TrendingUp size={20} />
            </div>
            <h1 className="text-xl font-bold text-slate-800">TimeSeries Analytics</h1>
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button className="bg-indigo-600 hover:bg-indigo-700">
                <Plus size={16} className="mr-1" /> Новий набір
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Створити набір даних</DialogTitle>
              </DialogHeader>
              <div className="space-y-3 mt-2">
                <Input
                  placeholder="Назва набору"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <Input
                  placeholder="Опис (необов'язково)"
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                />
                <Button onClick={handleCreate} className="w-full bg-indigo-600 hover:bg-indigo-700">
                  Створити
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {datasets.data?.map((ds) => (
            <Card
              key={ds.id}
              className="cursor-pointer hover:shadow-md transition-shadow border-slate-200"
              onClick={() => navigate(`/dataset/${ds.id}`)}
            >
              <CardHeader className="pb-2">
                <CardTitle className="text-lg flex items-center gap-2">
                  <Database size={18} className="text-indigo-500" />
                  {ds.name}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-slate-500 line-clamp-2">{ds.description || "Без опису"}</p>
                <p className="text-xs text-slate-400 mt-2">
                  {new Date(ds.createdAt).toLocaleDateString("uk-UA")}
                </p>
                <div className="flex justify-end mt-3">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-red-500 hover:text-red-700"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteDataset.mutate({ id: ds.id });
                    }}
                  >
                    <Trash2 size={16} />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {datasets.data?.length === 0 && (
          <div className="text-center py-20 text-slate-400">
            <Database size={48} className="mx-auto mb-4" />
            <p className="text-lg">Немає наборів даних</p>
            <p className="text-sm">Створіть перший набір для аналізу часових рядів</p>
          </div>
        )}
      </main>
    </div>
  );
}
