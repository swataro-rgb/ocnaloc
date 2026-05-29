# Setup — Ocean Tech Group Planning App

## Pré-requisitos

1. **Python 3.9+** (já disponível)
2. **Node.js 18+** — instale em https://nodejs.org

## Instalação (primeira vez)

### Backend Python
```bash
# Dependências já instaladas. Se precisar reinstalar:
pip3 install fastapi uvicorn sqlalchemy python-multipart pandas openpyxl
```

### Frontend React
```bash
cd frontend
npm install
```

## Iniciar

### Opção A — Script único
```bash
./start.sh
```

### Opção B — Manualmente (3 terminais)

**Terminal 1 — Dash Gantt (porta 8050):**
```bash
python3 app.py
```

**Terminal 2 — FastAPI Planning API (porta 8051):**
```bash
python3 -m uvicorn planning_backend:app --port 8051 --reload
```

**Terminal 3 — React Frontend (porta 3000):**
```bash
cd frontend
npm run dev
```

## Acesso

Abra **http://localhost:3000** no navegador.

- **Aba Alocação**: Gantt de alocação de consultores (requer planilha Excel)
- **Aba Planejamento**: Calendário de atividades com drag-and-drop

## Como usar o Planejamento

1. Clique no botão **⬆** no painel "Lista de Tarefas Pendentes"
2. Carregue a mesma planilha Excel usada na aba Alocação
3. As tarefas aparecerão no painel direito
4. **Arraste** uma tarefa para o calendário para programá-la
5. Um popup pedirá a hora início e fim
6. As horas programadas aparecem no calendário como blocos coloridos
7. **Arraste** um bloco de volta ao painel para desprogramar
8. O mini-calendário mostra o nível de ocupação por dia:
   - 🟣 Roxo: mais de 8h (hora extra)
   - 🟢 Verde: exatamente 8h
   - 🟠 Laranja: 5–8h
   - 🔴 Vermelho: menos de 5h
