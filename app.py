"""
Alocação de Consultores — Dash Gantt Dashboard
Layout: split left panel (tree) + right panel (gantt bars)
"""
import dash
from dash import dcc, html, Input, Output, State, ctx, ALL, no_update
import pandas as pd
import base64, io, os
from datetime import datetime
from flask import request as flask_request
from sqlalchemy import create_engine, text as _sql_text

# ── DB helpers ────────────────────────────────────────────────
# Em produção (Render) usa DATABASE_URL (Postgres do Neon) — o MESMO banco
# usado pelo backend FastAPI. Em dev cai no SQLite local.
_DEFAULT_DB = 'sqlite:///' + os.path.join(os.path.dirname(__file__), 'planning.db')
_DB_URL = os.getenv('DATABASE_URL', _DEFAULT_DB)
if _DB_URL.startswith('postgres://'):
    _DB_URL = _DB_URL.replace('postgres://', 'postgresql://', 1)

if _DB_URL.startswith('sqlite'):
    _engine = create_engine(_DB_URL, connect_args={"check_same_thread": False})
else:
    _engine = create_engine(_DB_URL, pool_pre_ping=True)

def load_from_db() -> str | None:
    """Read tasks table and return Gantt-compatible JSON, or None if empty."""
    try:
        with _engine.connect() as conn:
            df = pd.read_sql_query(
                "SELECT consultant,client,project,task_name,module,"
                "start_date,end_date,start_date_proj,end_date_proj,"
                "hours_planned,hours_released,hours_logged FROM tasks",
                conn,
            )
        if df.empty:
            return None
        df = df.rename(columns={
            'consultant':      'CONSULTOR',
            'client':          'CLIENTE',
            'project':         'PROJETO',
            'task_name':       'ETAPA',
            'module':          'MODULO',
            'start_date':      'DATA_INI_ETAPA',
            'end_date':        'DATA_FIM_ETAPA',
            'start_date_proj': 'DATA_INI_PROJ',
            'end_date_proj':   'DATA_FIM_PROJ',
            'hours_planned':   'HORAS_PLAN',
            'hours_released':  'HORAS_LIB',
            'hours_logged':    'HORAS_APON',
        })
        for col in ['DATA_INI_ETAPA','DATA_FIM_ETAPA','DATA_INI_PROJ','DATA_FIM_PROJ']:
            df[col] = pd.to_datetime(df[col], errors='coerce')
        for col in ['CONSULTOR','CLIENTE','PROJETO','ETAPA','MODULO']:
            df[col] = df[col].fillna('').astype(str)
        for col in ['HORAS_PLAN','HORAS_LIB','HORAS_APON']:
            df[col] = pd.to_numeric(df[col], errors='coerce').fillna(0)
        return df.to_json(date_format='iso')
    except Exception as ex:
        print(f'[DB] load_from_db error: {ex}')
        return None


def save_to_db(df: pd.DataFrame):
    """Persist the Gantt DataFrame to tasks table (full replace).
    Funciona em SQLite e Postgres via SQLAlchemy."""
    def _d(val):
        try:
            ts = pd.Timestamp(val)
            return ts.strftime('%Y-%m-%d') if not pd.isna(ts) else None
        except Exception:
            return None

    upsert_sql = _sql_text("""
        INSERT INTO tasks
            (id, consultant, client, project, task_name, module,
             start_date, end_date, start_date_proj, end_date_proj,
             hours_planned, hours_released, hours_logged)
        VALUES
            (:id, :consultant, :client, :project, :task_name, :module,
             :start_date, :end_date, :start_date_proj, :end_date_proj,
             :hours_planned, :hours_released, :hours_logged)
        ON CONFLICT (id) DO UPDATE SET
            consultant      = EXCLUDED.consultant,
            client          = EXCLUDED.client,
            project         = EXCLUDED.project,
            task_name       = EXCLUDED.task_name,
            module          = EXCLUDED.module,
            start_date      = EXCLUDED.start_date,
            end_date        = EXCLUDED.end_date,
            start_date_proj = EXCLUDED.start_date_proj,
            end_date_proj   = EXCLUDED.end_date_proj,
            hours_planned   = EXCLUDED.hours_planned,
            hours_released  = EXCLUDED.hours_released,
            hours_logged    = EXCLUDED.hours_logged
    """)

    try:
        with _engine.begin() as conn:
            conn.execute(_sql_text('DELETE FROM tasks'))
            for _, row in df.iterrows():
                task_id = f"{row.get('CONSULTOR','')}|{row.get('CLIENTE','')}|{row.get('PROJETO','')}|{row.get('ETAPA','')}"
                conn.execute(upsert_sql, {
                    'id':              task_id,
                    'consultant':      str(row.get('CONSULTOR','')),
                    'client':          str(row.get('CLIENTE','')),
                    'project':         str(row.get('PROJETO','')),
                    'task_name':       str(row.get('ETAPA','')),
                    'module':          str(row.get('MODULO','')) if row.get('MODULO') else None,
                    'start_date':      _d(row.get('DATA_INI_ETAPA')),
                    'end_date':        _d(row.get('DATA_FIM_ETAPA')),
                    'start_date_proj': _d(row.get('DATA_INI_PROJ')),
                    'end_date_proj':   _d(row.get('DATA_FIM_PROJ')),
                    'hours_planned':   float(row.get('HORAS_PLAN') or 0),
                    'hours_released':  float(row.get('HORAS_LIB') or 0),
                    'hours_logged':    float(row.get('HORAS_APON') or 0),
                })
        print(f'[DB] Saved {len(df)} tasks to DB.')
    except Exception as ex:
        print(f'[DB] save_to_db error: {ex}')

# ── Constants ─────────────────────────────────────────────────
PALETTE = [
    '#4F7FFF','#FF6370','#00C9A7','#FFB020','#A855F7',
    '#06B6D4','#F97316','#10B981','#EC4899','#F59E0B',
    '#6366F1','#14B8A6','#84CC16','#EF4444','#8B5CF6',
]
ROW_H  = 52     # px per row
DAY_PX = 18     # px per day
LEFT_W = 320    # left panel width

FIELD_ALIASES = {
    'CONSULTOR':     ['COLABORADOR','CONSULTOR'],
    'CLIENTE':       ['CLIENTES','CLIENTE'],
    'PROJETO':       ['PROJETO'],
    'ETAPA':         ['TAREFA','ETAPA'],
    'MODULO':        ['ESPECIALIDADE','MODULO'],
    'DATA_INI_PROJ': ['DT_INICIO_PROJETO','DATA_INICIO_PROJETO','DATA_INI_PROJETO','INICIO_PROJETO','DT_INI_PROJ'],
    'DATA_FIM_PROJ': ['DT_FIM_PROJETO','DATA_FIM_PROJETO','FIM_PROJETO'],
    'DATA_INI_ETAPA':['DT_INICIO_TAREFA','DATA_INICIO_ETAPA','DATA_INI_ETAPA','INICIO_ETAPA','DT_INI_ETAPA'],
    'DATA_FIM_ETAPA':['DT_FIM_TAREFA','DATA_FIM_ETAPA','FIM_ETAPA'],
    'HORAS_PLAN':    ['HORAS_PLANEJADAS','HORAS_PLAN'],
    'HORAS_LIB':     ['HORAS_LIBERADAS','HORAS_LIB'],
    'HORAS_APON':    ['HORAS_APONTADAS','HORAS_APON'],
}

def _split_projeto(projeto):
    """Separa 'CODIGO - Nome do Projeto' em (codigo, nome). Ex: '2025-12345 - Impl SAP'."""
    if ' - ' in projeto:
        idx = projeto.index(' - ')
        return projeto[:idx].strip(), projeto[idx + 3:].strip()
    return '', projeto


# ── App ───────────────────────────────────────────────────────
app = dash.Dash(
    __name__,
    external_stylesheets=[
        'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap',
    ],
    title='Alocação de Consultores',
    suppress_callback_exceptions=True,
)
server = app.server


# ── Helpers ──────────────────────────────────────────────────
def s(*children, gap=8, align='center', **kw):
    """Shortcut for a flex row div."""
    return html.Div(list(children), style={
        'display': 'flex', 'alignItems': align, 'gap': f'{gap}px', **kw,
    })

def txt(content, size=12, weight=400, color='#374151', **kw):
    return html.Span(content, style={
        'fontSize': f'{size}px', 'fontWeight': str(weight), 'color': color, **kw,
    })

def filter_chip(label, fid):
    return s(
        html.Span(label, style={
            'fontSize': '10px', 'fontWeight': '700', 'color': '#6366F1',
            'textTransform': 'uppercase', 'letterSpacing': '0.5px',
        }),
        dcc.Dropdown(id=fid, options=[], placeholder='Todos', clearable=True,
                     style={'minWidth': '120px', 'fontSize': '12px'}),
        gap=5,
    )

def pill_btn(label, bid, color='#F3F4F6', text='#374151', border='#E5E7EB', **kw):
    return html.Button(label, id=bid, n_clicks=0, style={
        'background': color, 'color': text, 'border': f'1px solid {border}',
        'borderRadius': '7px', 'padding': '5px 12px', 'cursor': 'pointer',
        'fontSize': '12px', 'fontWeight': '500', 'fontFamily': 'Inter, sans-serif', **kw,
    })

# ── Layout ────────────────────────────────────────────────────
app.layout = html.Div([
    dcc.Store(id='store-data'),
    dcc.Store(id='store-expanded',   data={}),
    dcc.Store(id='store-day-px',     data=DAY_PX),
    dcc.Store(id='store-min-date',   data=''),
    dcc.Store(id='store-group-by',   data='etapa'),
    dcc.Store(id='store-active-only', data=False),
    dcc.Store(id='store-url-consultant', data=''),
    html.Div(id='_dummy-today', style={'display': 'none'}),
    html.Div(id='_dummy-meta',  style={'display': 'none'}),

    # ─── Bar 1: Logo + Filtros + Upload ─────────────────────────
    html.Div([
        s(
            html.Div('📊', style={
                'background': 'linear-gradient(135deg,#4F7FFF,#8B5CF6)',
                'borderRadius': '7px', 'width': '26px', 'height': '26px',
                'display': 'flex', 'alignItems': 'center', 'justifyContent': 'center',
                'fontSize': '14px', 'flexShrink': '0',
            }),
            html.Span('Alocação', style={
                'fontWeight': '700', 'fontSize': '13px', 'color': '#111827', 'whiteSpace': 'nowrap',
            }),
            gap=6,
        ),
        html.Div(style={'width':'1px','height':'20px','background':'#E8ECF2','flexShrink':'0'}),
        dcc.Dropdown(id='f-consultor', options=[], placeholder='Colaborador', clearable=True,
                     multi=True, searchable=True, style={'minWidth':'130px','fontSize':'12px'}),
        dcc.Dropdown(id='f-cliente',   options=[], placeholder='Cliente',   clearable=True,
                     multi=True, searchable=True, style={'minWidth':'120px','fontSize':'12px'}),
        dcc.Dropdown(id='f-projeto',   options=[], placeholder='Projeto',   clearable=True,
                     multi=True, searchable=True, style={'minWidth':'120px','fontSize':'12px'}),
        dcc.Dropdown(id='f-etapa',     options=[], placeholder='Tarefa',    clearable=True,
                     multi=True, searchable=True, style={'minWidth':'120px','fontSize':'12px'}),
        dcc.Dropdown(id='f-modulo',    options=[], placeholder='Especialidade', clearable=True,
                     multi=True, searchable=True, style={'minWidth':'120px','fontSize':'12px'}),
        html.Button('✕', id='btn-clear', title='Limpar filtros', n_clicks=0, style={
            'background':'#FEF2F2','color':'#DC2626','border':'1px solid #FECACA',
            'borderRadius':'50%','width':'24px','height':'24px','cursor':'pointer',
            'fontWeight':'700','fontSize':'11px','fontFamily':'Inter,sans-serif',
            'padding':'0','display':'flex','alignItems':'center','justifyContent':'center',
            'flexShrink':'0',
        }),
        html.Div(style={'flex':'1'}),
        html.Div(style={'width':'1px','height':'20px','background':'#E8ECF2','flexShrink':'0'}),
        dcc.Upload(
            id='upload', accept='.xlsx,.xls',
            children=html.Button('⬆ Carregar', style={
                'background':'#4F7FFF','color':'white','border':'none','borderRadius':'7px',
                'padding':'5px 12px','fontWeight':'600','fontSize':'12px',
                'cursor':'pointer','fontFamily':'Inter,sans-serif','whiteSpace':'nowrap',
            }),
        ),
        html.Span(id='file-name', style={
            'fontSize':'11px','color':'#9CA3AF','maxWidth':'160px',
            'overflow':'hidden','textOverflow':'ellipsis','whiteSpace':'nowrap',
        }),
    ], style={
        'background':'white','borderBottom':'1px solid #E8ECF2',
        'padding':'6px 16px','display':'flex','alignItems':'center',
        'flexShrink':'0','boxShadow':'0 1px 4px rgba(0,0,0,.04)',
        'gap':'6px','zIndex':'20','overflowX':'auto',
    }),

    # ─── Bar 2: Ferramentas ───────────────────────────────────
    html.Div([
        # Zoom
        html.Span('Zoom', style={'fontSize':'11px','color':'#9CA3AF','fontWeight':'500','whiteSpace':'nowrap'}),
        pill_btn('−', 'btn-zoom-out', padding='2px 10px'),
        pill_btn('+', 'btn-zoom-in',  padding='2px 10px'),
        pill_btn('Hoje', 'btn-today', color='#FFF0F0', text='#FF4757', border='#FECACA'),
        html.Div(style={'width':'1px','height':'20px','background':'#E8ECF2','margin':'0 6px','flexShrink':'0'}),
        # Lookback
        html.Span('Últimos', style={'fontSize':'11px','color':'#6B7280','fontWeight':'500','whiteSpace':'nowrap'}),
        dcc.Input(id='nav-days-back', type='number', value=7, min=1, max=3650, debounce=True,
                  style={'width':'56px','fontSize':'12px','borderRadius':'6px',
                         'border':'1px solid #E5E7EB','padding':'3px 8px','fontFamily':'Inter,sans-serif'}),
        html.Span('dias', style={'fontSize':'11px','color':'#9CA3AF','whiteSpace':'nowrap'}),
        html.Div(style={'width':'1px','height':'20px','background':'#E8ECF2','margin':'0 6px','flexShrink':'0'}),
        # Future months
        html.Span('Meses futuros', style={'fontSize':'11px','color':'#6B7280','fontWeight':'500','whiteSpace':'nowrap'}),
        dcc.Input(id='nav-future-months', type='number', value=6, min=1, max=120, debounce=True,
                  style={'width':'50px','fontSize':'12px','borderRadius':'6px',
                         'border':'1px solid #E5E7EB','padding':'3px 8px','fontFamily':'Inter,sans-serif'}),
        html.Div(style={'width':'1px','height':'20px','background':'#E8ECF2','margin':'0 6px','flexShrink':'0'}),
        # Active flag
        html.Button('Alocados agora', id='btn-active-only', n_clicks=0, style={
            'background':'#F9FAFB','color':'#6B7280','border':'1px solid #E5E7EB',
            'borderRadius':'7px','padding':'4px 14px','cursor':'pointer',
            'fontSize':'11px','fontWeight':'500','fontFamily':'Inter,sans-serif',
            'whiteSpace':'nowrap','flexShrink':'0',
        }),
    ], style={
        'background':'#F8F9FC','borderBottom':'1px solid #E8ECF2',
        'padding':'5px 16px','display':'flex','alignItems':'center',
        'flexShrink':'0','gap':'6px','overflowX':'auto',
    }),

    # ─── Gantt card ──────────────────────────────────────────
    html.Div([
        html.Div([

            # ── Left panel
            html.Div([
                html.Div([  # column header (two rows)
                    # Row 1: label + expand/collapse
                    html.Div([
                        html.Span(id='col-header-label', children='Consultor / Projeto', style={
                            'fontSize': '11px', 'fontWeight': '700', 'color': '#9CA3AF',
                            'textTransform': 'uppercase', 'letterSpacing': '0.5px',
                        }),
                        html.Div([
                            html.Button('⊞', id='btn-expand-all', n_clicks=0, title='Expandir todos',
                                style={
                                    'background': '#EEF2FF', 'color': '#6366F1',
                                    'border': '1px solid #C7D2FE', 'borderRadius': '6px',
                                    'width': '24px', 'height': '24px', 'cursor': 'pointer',
                                    'fontSize': '13px', 'lineHeight': '1', 'padding': '0',
                                    'display': 'flex', 'alignItems': 'center', 'justifyContent': 'center',
                                    'fontFamily': 'Inter, sans-serif',
                                }),
                            html.Button('⊟', id='btn-collapse-all', n_clicks=0, title='Agrupar todos',
                                style={
                                    'background': '#F3F4F6', 'color': '#6B7280',
                                    'border': '1px solid #E5E7EB', 'borderRadius': '6px',
                                    'width': '24px', 'height': '24px', 'cursor': 'pointer',
                                    'fontSize': '13px', 'lineHeight': '1', 'padding': '0',
                                    'display': 'flex', 'alignItems': 'center', 'justifyContent': 'center',
                                    'fontFamily': 'Inter, sans-serif',
                                }),
                        ], style={'display': 'flex', 'gap': '4px', 'marginLeft': 'auto', 'marginRight': '8px'}),
                    ], style={'display': 'flex', 'alignItems': 'center', 'padding': '0 0 0 14px', 'height': '36px'}),

                    # Row 2: group-by toggle
                    html.Div([
                        html.Span('Agrupar:', style={
                            'fontSize': '10px', 'color': '#9CA3AF', 'fontWeight': '500',
                            'marginRight': '4px',
                        }),
                        *[html.Button(lbl, id={'type': 'grp-btn', 'index': key}, n_clicks=0, style={
                            'fontSize': '11px', 'fontWeight': '500', 'cursor': 'pointer',
                            'border': '1px solid #E5E7EB', 'borderRadius': '5px',
                            'padding': '2px 10px', 'fontFamily': 'Inter, sans-serif',
                            'background': '#EEF2FF' if key == 'etapa' else '#F9FAFB',
                            'color': '#4F7FFF' if key == 'etapa' else '#6B7280',
                            'borderColor': '#C7D2FE' if key == 'etapa' else '#E5E7EB',
                        }) for lbl, key in [('Consultor','consultor'),('Cliente','cliente'),('Projeto','projeto'),('Etapa','etapa')]],
                    ], id='grp-bar', style={
                        'display': 'flex', 'alignItems': 'center',
                        'padding': '0 8px 0 14px', 'height': '28px',
                        'borderTop': '1px solid #F0F2F7',
                    }),
                ], style={
                    'height': '64px', 'display': 'flex', 'flexDirection': 'column',
                    'borderBottom': '1px solid #E8ECF2',
                    'background': 'white', 'flexShrink': '0',
                }),
                html.Div(id='tree-body', style={
                    'flex': '1', 'overflowY': 'hidden', 'overflowX': 'hidden',
                }),
            ], id='left-panel', style={
                'width': f'{LEFT_W}px', 'flexShrink': '0',
                'display': 'flex', 'flexDirection': 'column',
                'background': 'white',
            }),

            # ── Resizer
            html.Div(id='panel-resizer', style={
                'width': '6px', 'flexShrink': '0', 'cursor': 'col-resize',
                'background': '#E8ECF2', 'position': 'relative', 'zIndex': '10',
                'transition': 'background .15s',
            }),

            # ── Right panel
            html.Div([
                html.Div([  # timeline header (scrolls horizontally via JS)
                    html.Div(id='timeline-inner', style={
                        'position': 'absolute', 'top': '0', 'left': '0',
                        'height': '100%', 'display': 'flex', 'flexDirection': 'column',
                    }),
                ], id='timeline-header', style={
                    'height': '66px', 'position': 'relative',
                    'overflowX': 'hidden', 'overflowY': 'hidden',
                    'borderBottom': '1px solid #E8ECF2',
                    'background': 'white', 'flexShrink': '0',
                }),
                html.Div(
                    html.Div(id='gantt-inner', style={'position': 'relative'}),
                    id='gantt-body',
                    style={'flex': '1', 'overflow': 'auto', 'background': '#FAFBFF'},
                ),
            ], style={
                'flex': '1', 'display': 'flex', 'flexDirection': 'column',
                'overflow': 'hidden', 'minWidth': '0',
            }),

        ], style={
            'flex': '1', 'display': 'flex', 'overflow': 'hidden',
            'borderRadius': '12px', 'border': '1px solid #E8ECF2',
            'boxShadow': '0 4px 20px rgba(0,0,0,.07)',
        }),
    ], style={
        'flex': '1', 'overflow': 'hidden', 'padding': '12px',
        'display': 'flex', 'flexDirection': 'column',
    }),

], style={
    'display': 'flex', 'flexDirection': 'column', 'height': '100vh',
    'fontFamily': 'Inter, system-ui, sans-serif',
    'background': '#F4F6FA', 'overflow': 'hidden',
})


# ── Excel parsing ─────────────────────────────────────────────
def norm_col(c):
    return (str(c).strip().upper()
            .replace('Á','A').replace('Â','A').replace('À','A').replace('Ã','A')
            .replace('É','E').replace('Ê','E').replace('Í','I')
            .replace('Ó','O').replace('Ô','O').replace('Õ','O')
            .replace('Ú','U').replace('Ç','C').replace(' ','_'))

def parse_excel(contents, filename):
    _, data = contents.split(',')
    raw = pd.read_excel(io.BytesIO(base64.b64decode(data)), engine='openpyxl')
    raw.columns = [norm_col(c) for c in raw.columns]

    out = {}
    for canon, aliases in FIELD_ALIASES.items():
        for alias in aliases:
            if alias in raw.columns:
                out[canon] = raw[alias]
                break
        if canon not in out:
            out[canon] = None

    df = pd.DataFrame(out)
    for col in ['DATA_INI_PROJ','DATA_FIM_PROJ','DATA_INI_ETAPA','DATA_FIM_ETAPA']:
        df[col] = pd.to_datetime(df[col], errors='coerce', dayfirst=True)
    for col in ['CONSULTOR','CLIENTE','PROJETO','ETAPA','MODULO']:
        df[col] = df[col].fillna('').astype(str).str.strip()
    for col in ['HORAS_PLAN','HORAS_LIB','HORAS_APON']:
        df[col] = pd.to_numeric(df[col], errors='coerce').fillna(0)

    return df.dropna(subset=['CONSULTOR']).query("CONSULTOR != ''").to_json(date_format='iso')


def _fmt_h(val):
    try:
        v = float(val)
        return f"{v:.0f}h" if v > 0 else "—"
    except Exception:
        return "—"

def _hours_tip(df_slice):
    return (f"Plan: {_fmt_h(df_slice['HORAS_PLAN'].sum())}  "
            f"Lib: {_fmt_h(df_slice['HORAS_LIB'].sum())}  "
            f"Apon: {_fmt_h(df_slice['HORAS_APON'].sum())}")

# ── Flat row builders ─────────────────────────────────────────
def build_rows(df, expanded, color_map, group_by='consultor'):
    if group_by == 'etapa':
        return _rows_by_etapa(df, expanded, color_map)
    if group_by == 'cliente':
        return _rows_by_cliente(df, expanded, color_map)
    if group_by == 'projeto':
        return _rows_by_projeto(df, expanded, color_map)
    return _rows_by_consultor(df, expanded, color_map)


def _consultor_bars(df, consultor, color):
    """Helper: etapa/tarefa segment bars for a colaborador row."""
    cols = ['DATA_INI_ETAPA','DATA_FIM_ETAPA','ETAPA','PROJETO','CLIENTE',
            'HORAS_PLAN','HORAS_LIB','HORAS_APON']
    segs = (df[cols].dropna(subset=['DATA_INI_ETAPA','DATA_FIM_ETAPA'])
            .drop_duplicates(['DATA_INI_ETAPA','DATA_FIM_ETAPA','ETAPA']))
    bars = []
    for r in segs.itertuples():
        seg_df = df[(df['ETAPA']==r.ETAPA) & (df['DATA_INI_ETAPA']==r.DATA_INI_ETAPA)]
        tip = (f"{consultor}\n{r.ETAPA}\n{r.PROJETO} · {r.CLIENTE}\n"
               f"{r.DATA_INI_ETAPA.strftime('%d/%m/%Y')} → {r.DATA_FIM_ETAPA.strftime('%d/%m/%Y')}\n"
               f"{_hours_tip(seg_df)}")
        bars.append((r.DATA_INI_ETAPA, r.DATA_FIM_ETAPA, tip))
    return bars


def _rows_by_consultor(df, expanded, color_map):
    """Flat list — one row per CONSULTOR, no children."""
    rows = []
    for consultor in sorted(df['CONSULTOR'].unique()):
        c_df  = df[df['CONSULTOR'] == consultor]
        color = color_map[consultor]
        rows.append(dict(label=consultor, level='consultor', key=None,
                         color=color, open=False,
                         bars=_consultor_bars(c_df, consultor, color),
                         count=c_df['CLIENTE'].nunique(), count_label=' cl.',
                         subtitle=''))
    return rows


def _rows_by_cliente(df, expanded, color_map):
    """Two levels: CONSULTOR → CLIENTE."""
    rows = []
    for consultor in sorted(df['CONSULTOR'].unique()):
        c_df   = df[df['CONSULTOR'] == consultor]
        c_key  = f'C|{consultor}'
        c_open = expanded.get(c_key, True)
        color  = color_map[consultor]

        rows.append(dict(label=consultor, level='consultor', key=c_key,
                         color=color, open=c_open,
                         bars=_consultor_bars(c_df, consultor, color),
                         count=c_df['CLIENTE'].nunique(), count_label=' cl.',
                         subtitle=''))
        if not c_open:
            continue

        for cliente in sorted(c_df['CLIENTE'].unique()):
            cl_df  = c_df[c_df['CLIENTE'] == cliente]
            cl_s   = cl_df['DATA_INI_PROJ'].min()
            cl_e   = cl_df['DATA_FIM_PROJ'].max()
            cl_tip = (f"{cliente}\n"
                      + (f"{cl_s.strftime('%d/%m/%Y')} → {cl_e.strftime('%d/%m/%Y')}"
                         if pd.notna(cl_s) else ''))
            rows.append(dict(label=cliente, level='cliente', key=None,
                             color=color, open=False,
                             bars=[(cl_s, cl_e, cl_tip)] if pd.notna(cl_s) else [],
                             count=cl_df['PROJETO'].nunique(), count_label=' pr.',
                             subtitle=''))
    return rows


def _rows_by_projeto(df, expanded, color_map):
    """Three levels: CONSULTOR → CLIENTE → PROJETO."""
    rows = []
    for consultor in sorted(df['CONSULTOR'].unique()):
        c_df   = df[df['CONSULTOR'] == consultor]
        c_key  = f'C|{consultor}'
        c_open = expanded.get(c_key, True)
        color  = color_map[consultor]

        rows.append(dict(label=consultor, level='consultor', key=c_key,
                         color=color, open=c_open,
                         bars=_consultor_bars(c_df, consultor, color),
                         count=c_df['CLIENTE'].nunique(), count_label=' cl.',
                         subtitle=''))
        if not c_open:
            continue

        for cliente in sorted(c_df['CLIENTE'].unique()):
            cl_df   = c_df[c_df['CLIENTE'] == cliente]
            cl_key  = f'CL|{c_key}|{cliente}'
            cl_open = expanded.get(cl_key, True)
            cl_s    = cl_df['DATA_INI_PROJ'].min()
            cl_e    = cl_df['DATA_FIM_PROJ'].max()
            cl_tip  = (f"{cliente}\n"
                       + (f"{cl_s.strftime('%d/%m/%Y')} → {cl_e.strftime('%d/%m/%Y')}"
                          if pd.notna(cl_s) else ''))
            rows.append(dict(label=cliente, level='cliente', key=cl_key,
                             color=color, open=cl_open,
                             bars=[(cl_s, cl_e, cl_tip)] if pd.notna(cl_s) else [],
                             count=cl_df['PROJETO'].nunique(), count_label=' pr.',
                             subtitle=''))
            if not cl_open:
                continue

            for projeto in sorted(cl_df['PROJETO'].unique()):
                p_df              = cl_df[cl_df['PROJETO'] == projeto]
                p_s               = p_df['DATA_INI_PROJ'].min()
                p_e               = p_df['DATA_FIM_PROJ'].max()
                p_code, p_display = _split_projeto(projeto)
                p_tip             = (f"{projeto}\n"
                                     + (f"{p_s.strftime('%d/%m/%Y')} → {p_e.strftime('%d/%m/%Y')}"
                                        if pd.notna(p_s) else ''))
                rows.append(dict(label=p_display, level='projeto', key=None,
                                 color=color, open=False,
                                 bars=[(p_s, p_e, p_tip)] if pd.notna(p_s) else [],
                                 count=p_df['ETAPA'].nunique(), count_label=' et.',
                                 subtitle=cliente, proj_code=p_code))
    return rows


def _rows_by_etapa(df, expanded, color_map):
    """Four levels: CONSULTOR → CLIENTE → PROJETO → ETAPA."""
    rows = []
    for consultor in sorted(df['CONSULTOR'].unique()):
        c_df   = df[df['CONSULTOR'] == consultor]
        c_key  = f'C|{consultor}'
        c_open = expanded.get(c_key, True)
        color  = color_map[consultor]

        rows.append(dict(label=consultor, level='consultor', key=c_key,
                         color=color, open=c_open,
                         bars=_consultor_bars(c_df, consultor, color),
                         count=c_df['CLIENTE'].nunique(), count_label=' cl.',
                         subtitle=''))
        if not c_open:
            continue

        for cliente in sorted(c_df['CLIENTE'].unique()):
            cl_df   = c_df[c_df['CLIENTE'] == cliente]
            cl_key  = f'CL|{c_key}|{cliente}'
            cl_open = expanded.get(cl_key, True)
            cl_s    = cl_df['DATA_INI_PROJ'].min()
            cl_e    = cl_df['DATA_FIM_PROJ'].max()
            cl_tip  = (f"{cliente}\n"
                       + (f"{cl_s.strftime('%d/%m/%Y')} → {cl_e.strftime('%d/%m/%Y')}"
                          if pd.notna(cl_s) else ''))
            rows.append(dict(label=cliente, level='cliente', key=cl_key,
                             color=color, open=cl_open,
                             bars=[(cl_s, cl_e, cl_tip)] if pd.notna(cl_s) else [],
                             count=cl_df['PROJETO'].nunique(), count_label=' pr.',
                             subtitle=''))
            if not cl_open:
                continue

            for projeto in sorted(cl_df['PROJETO'].unique()):
                p_df              = cl_df[cl_df['PROJETO'] == projeto]
                p_key             = f'P|{cl_key}|{projeto}'
                p_open            = expanded.get(p_key, True)
                p_s               = p_df['DATA_INI_PROJ'].min()
                p_e               = p_df['DATA_FIM_PROJ'].max()
                p_code, p_display = _split_projeto(projeto)
                p_tip             = (f"{projeto}\n"
                                     + (f"{p_s.strftime('%d/%m/%Y')} → {p_e.strftime('%d/%m/%Y')}"
                                        if pd.notna(p_s) else ''))
                rows.append(dict(label=p_display, level='projeto', key=p_key,
                                 color=color, open=p_open,
                                 bars=[(p_s, p_e, p_tip)] if pd.notna(p_s) else [],
                                 count=p_df['ETAPA'].nunique(), count_label=' et.',
                                 subtitle=cliente, proj_code=p_code))
                if not p_open:
                    continue

                for etapa in sorted(p_df['ETAPA'].unique()):
                    e_df   = p_df[p_df['ETAPA'] == etapa]
                    e_s    = e_df['DATA_INI_ETAPA'].min()
                    e_e    = e_df['DATA_FIM_ETAPA'].max()
                    mods   = [m for m in e_df['MODULO'].dropna().unique() if m]
                    modulo = ', '.join(sorted(mods))
                    e_tip  = (f"{etapa}\n{consultor} · {cliente} · {projeto}\n"
                              + (f"{e_s.strftime('%d/%m/%Y')} → {e_e.strftime('%d/%m/%Y')}\n"
                                 f"{_hours_tip(e_df)}" if pd.notna(e_s) else ''))
                    rows.append(dict(label=etapa, level='etapa', key=None,
                                     color=color, open=False,
                                     bars=[(e_s, e_e, e_tip)] if pd.notna(e_s) else [],
                                     count=0, subtitle=projeto, modulo=modulo))
    return rows


def _rows_active_only(df, color_map, expanded):
    """CONSULTOR → ETAPA hierarchy, only active/future etapas."""
    today_ts = pd.Timestamp(datetime.now().date())
    cols = ['CONSULTOR','CLIENTE','PROJETO','ETAPA','DATA_INI_ETAPA','DATA_FIM_ETAPA']
    etapa_df = (df[cols]
                .dropna(subset=['DATA_INI_ETAPA','DATA_FIM_ETAPA'])
                .drop_duplicates(['CONSULTOR','CLIENTE','PROJETO','ETAPA'])
                .query('DATA_FIM_ETAPA >= @today_ts')
                .sort_values(['CONSULTOR','CLIENTE','PROJETO','DATA_INI_ETAPA']))

    rows = []
    for consultor in etapa_df['CONSULTOR'].unique():
        c_df   = etapa_df[etapa_df['CONSULTOR'] == consultor]
        c_key  = f'C|{consultor}'
        c_open = expanded.get(c_key, True)
        color  = color_map.get(consultor, PALETTE[0])

        # Consultor-level bars: one segment per active etapa
        c_bars = [(r.DATA_INI_ETAPA, r.DATA_FIM_ETAPA,
                   f"{consultor}\n{r.ETAPA}\n{r.PROJETO} · {r.CLIENTE}\n"
                   f"{r.DATA_INI_ETAPA.strftime('%d/%m/%Y')} → {r.DATA_FIM_ETAPA.strftime('%d/%m/%Y')}")
                  for r in c_df.itertuples()]

        rows.append(dict(label=consultor, level='consultor', key=c_key,
                         color=color, open=c_open, bars=c_bars,
                         count=len(c_df), count_label=' et.', subtitle=''))
        if not c_open:
            continue

        for r in c_df.itertuples():
            subtitle = f"{r.CLIENTE} / {r.PROJETO}"
            seg_df   = df[(df['CONSULTOR']==consultor) & (df['ETAPA']==r.ETAPA) &
                          (df['DATA_INI_ETAPA']==r.DATA_INI_ETAPA)]
            mods     = [m for m in seg_df['MODULO'].dropna().unique() if m]
            modulo   = ', '.join(sorted(mods))
            tip      = (f"{r.ETAPA}\n{consultor} · {subtitle}\n"
                        f"{r.DATA_INI_ETAPA.strftime('%d/%m/%Y')} → {r.DATA_FIM_ETAPA.strftime('%d/%m/%Y')}\n"
                        f"{_hours_tip(seg_df)}")
            rows.append(dict(
                label=r.ETAPA, level='etapa', key=None,
                color=color, open=False,
                bars=[(r.DATA_INI_ETAPA, r.DATA_FIM_ETAPA, tip)],
                count=0, subtitle=subtitle, modulo=modulo,
                indent_override=28, active_row=True,
            ))
    return rows


# ── Left panel HTML ───────────────────────────────────────────
INDENT = {'consultor': 10, 'cliente': 28, 'projeto': 46, 'etapa': 64}

def build_avatar(label, color):
    initials = ''.join(w[0] for w in label.split()[:2]).upper()
    return html.Div(initials, style={
        'width': '30px', 'height': '30px', 'borderRadius': '50%',
        'background': color, 'color': 'white',
        'display': 'flex', 'alignItems': 'center', 'justifyContent': 'center',
        'fontSize': '10px', 'fontWeight': '700', 'flexShrink': '0',
        'boxShadow': f'0 2px 6px {color}55',
    })

def build_dot(color, size=10, opacity=1.0):
    return html.Div(style={
        'width': f'{size}px', 'height': f'{size}px',
        'borderRadius': '50%', 'background': color,
        'opacity': str(opacity), 'flexShrink': '0',
    })

def build_tree_row(row, i):
    level   = row['level']
    indent  = row.get('indent_override', INDENT[level])
    color   = row['color']
    is_open = row.get('open', False)
    key     = row.get('key')
    bg      = {'consultor':'#F7F9FF','cliente':'#FAFBFF','projeto':'white','etapa':'white'}[level]

    # Toggle
    if key:
        toggle = html.Button(
            '▼' if is_open else '▶',
            id={'type': 'toggle', 'index': key},
            n_clicks=0,
            className='toggle-btn',
        )
    else:
        toggle = html.Div(style={'width': '20px', 'flexShrink': '0'})

    # Icon
    if level == 'consultor':
        icon = build_avatar(row['label'], color)
        icon_gap = 10
    elif level == 'cliente':
        icon = build_dot(color, 10)
        icon_gap = 8
    elif level == 'projeto':
        icon = build_dot(color, 8, 0.65)
        icon_gap = 8
    else:
        icon = html.Div('—', style={
            'fontSize': '10px', 'color': '#D1D5DB', 'flexShrink': '0', 'width': '14px',
        })
        icon_gap = 6

    # Label block
    is_active_row = row.get('active_row', False)
    label_block = html.Div([
        html.Div(row['label'], style={
            'fontSize': '12px' if level in ('consultor','cliente') or is_active_row else '11px',
            'fontWeight': ('600' if level == 'consultor' else
                           '600' if is_active_row else
                           '500' if level in ('cliente','projeto') else '400'),
            'color': ('#111827' if level == 'consultor' else
                      '#1F2937' if is_active_row else
                      '#374151' if level in ('cliente','projeto') else '#6B7280'),
            'overflow': 'hidden', 'textOverflow': 'ellipsis', 'whiteSpace': 'nowrap',
        }),
        *([ html.Div(row['proj_code'], style={
            'fontSize': '10px',
            'color': '#6B7280',
            'overflow': 'hidden', 'textOverflow': 'ellipsis', 'whiteSpace': 'nowrap',
            'marginTop': '1px', 'fontWeight': '500', 'fontFamily': 'monospace',
            'letterSpacing': '0.2px',
        }) ] if row.get('proj_code') and level == 'projeto' else []),
        *([ html.Div(row['subtitle'], style={
            'fontSize': '10px',
            'color': '#6366F1' if is_active_row else '#9CA3AF',
            'overflow': 'hidden', 'textOverflow': 'ellipsis', 'whiteSpace': 'nowrap',
            'marginTop': '1px', 'fontWeight': '500' if is_active_row else '400',
        }) ] if row.get('subtitle') and level in ('cliente','projeto','etapa') else []),
        *([ html.Div(row['modulo'], style={
            'fontSize': '10px',
            'color': '#8B5CF6',
            'overflow': 'hidden', 'textOverflow': 'ellipsis', 'whiteSpace': 'nowrap',
            'marginTop': '1px', 'fontWeight': '500', 'fontStyle': 'italic',
        }) ] if row.get('modulo') and level == 'etapa' else []),
    ], style={'flex': '1', 'overflow': 'hidden', 'minWidth': '0'})

    # Count badge
    count_label = row.get('count_label', ' et.')
    if row['count'] and level != 'etapa':
        badge = html.Div([
            html.Span(str(row['count']), style={
                'fontSize': '11px', 'fontWeight': '600', 'color': '#6B7280',
            }),
            html.Span(count_label, style={'fontSize': '10px', 'color': '#9CA3AF'}),
        ], style={
            'width': '60px', 'flexShrink': '0', 'display': 'flex',
            'alignItems': 'center', 'justifyContent': 'flex-end',
            'paddingRight': '14px', 'gap': '1px',
        })
    else:
        badge = html.Div(style={'width': '60px', 'flexShrink': '0'})

    border_left = f'3px solid {color}' if is_active_row else 'none'
    return html.Div([
        html.Div(style={'width': f'{indent}px', 'flexShrink': '0'}),
        toggle,
        html.Div(style={'width': f'{icon_gap}px', 'flexShrink': '0'}),
        icon,
        html.Div(style={'width': '10px', 'flexShrink': '0'}),
        label_block,
        badge,
    ], className='tree-row', style={
        'height': f'{ROW_H}px', 'display': 'flex', 'alignItems': 'center',
        'borderBottom': '1px solid #F0F2F7', 'background': bg,
        'cursor': 'pointer' if key else 'default',
        'borderLeft': border_left,
    })


# ── Timeline HTML ─────────────────────────────────────────────
def build_timeline(min_date, max_date, day_px):
    from calendar import monthrange
    total_days = (max_date - min_date).days + 1
    total_w    = total_days * day_px

    months_row, weeks_row, days_row = [], [], []
    d = datetime(min_date.year, min_date.month, 1)

    while d.date() <= max_date:
        m_start = datetime(d.year, d.month, 1).date()
        m_end   = datetime(d.year, d.month, monthrange(d.year, d.month)[1]).date()

        # Clamp ao intervalo visível
        vis_start = max(m_start, min_date)
        vis_end   = min(m_end, max_date)
        mw = ((vis_end - vis_start).days + 1) * day_px

        months_row.append(html.Div(d.strftime('%b %Y').upper(), style={
            'width': f'{mw}px', 'flexShrink': '0',
            'display': 'flex', 'alignItems': 'center', 'justifyContent': 'center',
            'fontSize': '11px', 'fontWeight': '700', 'color': '#374151',
            'borderRight': '1px solid #E8ECF2', 'letterSpacing': '0.3px',
            'whiteSpace': 'nowrap',
        }))

        # Semanas dentro da porção visível do mês
        w = vis_start
        while w <= vis_end:
            w_end = min(vis_end, datetime(w.year, w.month,
                        min(w.day + 6, monthrange(w.year, w.month)[1])).date())
            ww    = ((w_end - w).days + 1) * day_px
            wnum  = (w.day - 1) // 7 + 1
            weeks_row.append(html.Div(f'S{wnum}', style={
                'width': f'{ww}px', 'flexShrink': '0',
                'display': 'flex', 'alignItems': 'center', 'justifyContent': 'center',
                'fontSize': '9px', 'fontWeight': '500', 'color': '#9CA3AF',
                'borderRight': '1px solid #F0F2F7', 'whiteSpace': 'nowrap',
            }))
            nxt = w.toordinal() + 7
            w = datetime.fromordinal(min(nxt, vis_end.toordinal() + 1)).date()

        # Dias dentro da porção visível do mês
        cur = vis_start
        while cur <= vis_end:
            is_first   = cur.day == 1
            is_weekend = cur.weekday() >= 5
            show_label = day_px >= 14 or cur.day % 5 == 1
            label = str(cur.day) if show_label else ''
            days_row.append(html.Div(label, style={
                'width': f'{day_px}px', 'flexShrink': '0',
                'display': 'flex', 'alignItems': 'center', 'justifyContent': 'center',
                'fontSize': '8px', 'fontWeight': '600' if is_first else '400',
                'color': '#C0375A' if is_weekend else ('#6366F1' if is_first else '#C9CDD4'),
                'background': 'rgba(243,244,246,.6)' if is_weekend else 'transparent',
                'borderRight': '1px solid #E8ECF2' if is_first else 'none',
                'whiteSpace': 'nowrap', 'overflow': 'hidden',
            }))
            nday = cur.toordinal() + 1
            if nday > vis_end.toordinal():
                break
            cur = datetime.fromordinal(nday).date()

        if d.month == 12:
            d = datetime(d.year + 1, 1, 1)
        else:
            d = datetime(d.year, d.month + 1, 1)

    return [
        html.Div(months_row, style={
            'display': 'flex', 'height': '26px',
            'width': f'{total_w}px', 'flexShrink': '0',
        }),
        html.Div(weeks_row, style={
            'display': 'flex', 'height': '22px',
            'borderTop': '1px solid #E8ECF2',
            'width': f'{total_w}px', 'flexShrink': '0',
        }),
        html.Div(days_row, style={
            'display': 'flex', 'height': '18px',
            'borderTop': '1px solid #F0F2F7',
            'width': f'{total_w}px', 'flexShrink': '0',
        }),
    ]


# ── Gantt bars HTML ───────────────────────────────────────────
BAR_STYLE = {
    'consultor': dict(h=22, top_off=15, opacity='.92'),
    'cliente':   dict(h=14, top_off=19, opacity='.50'),
    'projeto':   dict(h=16, top_off=18, opacity='.68'),
    'etapa':     dict(h=22, top_off=15, opacity='.88'),
}

def build_bars(rows, min_date, max_date, day_px):
    total_days = (max_date - min_date).days + 1
    total_w    = total_days * day_px
    total_h    = len(rows) * ROW_H

    children = []

    # Row background bands
    for i, row in enumerate(rows):
        bg = '#F5F7FF' if row['level'] == 'consultor' else \
             '#FAFBFF' if row['level'] == 'cliente' else \
             'white'
        children.append(html.Div(style={
            'position': 'absolute', 'left': '0', 'right': '0',
            'top': f'{i * ROW_H}px', 'height': f'{ROW_H}px',
            'background': bg if i % 2 == 0 else ('rgba(248,250,255,.5)' if bg == 'white' else bg),
            'borderBottom': '1px solid #F0F2F7',
        }))

    # Month grid lines
    d = datetime(min_date.year, min_date.month, 1).date()
    from calendar import monthrange as mr
    while d <= max_date:
        x = (d - min_date).days * day_px
        children.append(html.Div(style={
            'position': 'absolute', 'left': f'{x}px',
            'top': '0', 'height': f'{total_h}px',
            'width': '1px', 'background': '#E8ECF2', 'pointerEvents': 'none',
        }))
        if d.month == 12:
            d = type(d)(d.year + 1, 1, 1)
        else:
            d = type(d)(d.year, d.month + 1, 1)

    # Today line
    today = datetime.now().date()
    if min_date <= today <= max_date:
        tx = (today - min_date).days * day_px
        children.append(html.Div([
            html.Div(style={
                'position': 'absolute', 'left': f'{tx}px', 'top': '0',
                'height': f'{total_h}px', 'width': '2px',
                'background': '#FF4757', 'pointerEvents': 'none',
            }),
            html.Span('Hoje', style={
                'position': 'absolute', 'left': f'{tx + 4}px', 'top': '4px',
                'fontSize': '9px', 'fontWeight': '700', 'color': '#FF4757',
                'pointerEvents': 'none', 'letterSpacing': '0.2px',
            }),
        ]))

    # Bars
    for i, row in enumerate(rows):
        style_cfg = BAR_STYLE[row['level']]
        color     = row['color']
        is_etapa  = row['level'] == 'etapa'

        for s_dt, e_dt, tip in row['bars']:
            if pd.isna(s_dt) or pd.isna(e_dt):
                continue
            s_d = s_dt.date() if hasattr(s_dt, 'date') else s_dt
            e_d = e_dt.date() if hasattr(e_dt, 'date') else e_dt
            x   = (s_d - min_date).days * day_px
            w   = max(day_px * 2, (e_d - s_d).days * day_px + day_px)
            y   = i * ROW_H + style_cfg['top_off']

            # For etapa bars: show label text inside
            bar_children = []
            if is_etapa and w > 36:
                bar_children.append(html.Span(row['label'], style={
                    'fontSize': '9px', 'fontWeight': '600',
                    'color': 'rgba(255,255,255,.93)',
                    'padding': '0 7px', 'whiteSpace': 'nowrap',
                    'overflow': 'hidden', 'textOverflow': 'ellipsis',
                    'pointerEvents': 'none', 'letterSpacing': '0.2px',
                    'display': 'block', 'width': '100%',
                }))

            children.append(html.Div(bar_children, style={
                'position': 'absolute',
                'left': f'{x}px', 'width': f'{w}px',
                'top': f'{y}px', 'height': f"{style_cfg['h']}px",
                'background': color,
                'opacity': style_cfg['opacity'],
                'borderRadius': '7px',
                'boxShadow': f'0 2px 6px {color}44',
                'display': 'flex', 'alignItems': 'center',
            }, className='g-bar', **{'data-tip': tip}))

    return html.Div(children, style={
        'position': 'relative',
        'width': f'{total_w}px',
        'height': f'{total_h}px',
    })


# ── Callbacks ─────────────────────────────────────────────────

def _opts_from_df(df, field):
    return [{'label': v, 'value': v} for v in sorted(df[field].dropna().unique()) if v]

def _df_to_outputs(df, label):
    df_json = df.to_json(date_format='iso')
    return (df_json, label,
            _opts_from_df(df, 'CONSULTOR'), _opts_from_df(df, 'CLIENTE'),
            _opts_from_df(df, 'PROJETO'),   _opts_from_df(df, 'ETAPA'),
            _opts_from_df(df, 'MODULO'))


# Load persisted data on page open
@app.callback(
    Output('store-data',   'data'),
    Output('file-name',    'children'),
    Output('f-consultor',  'options'),
    Output('f-cliente',    'options'),
    Output('f-projeto',    'options'),
    Output('f-etapa',      'options'),
    Output('f-modulo',     'options'),
    Input('store-data', 'id'),   # fires once on mount
    prevent_initial_call=False,
)
def on_init(_):
    df_json = load_from_db()
    if not df_json:
        return (no_update, 'Nenhum dado carregado', [], [], [], [], [])
    df = pd.read_json(io.StringIO(df_json))
    return _df_to_outputs(df, 'Dados carregados do banco')


@app.callback(
    Output('store-data',   'data', allow_duplicate=True),
    Output('file-name',    'children', allow_duplicate=True),
    Output('f-consultor',  'options', allow_duplicate=True),
    Output('f-cliente',    'options', allow_duplicate=True),
    Output('f-projeto',    'options', allow_duplicate=True),
    Output('f-etapa',      'options', allow_duplicate=True),
    Output('f-modulo',     'options', allow_duplicate=True),
    Input('upload', 'contents'),
    State('upload', 'filename'),
    prevent_initial_call=True,
)
def on_upload(contents, filename):
    if not contents:
        return [no_update] * 7
    try:
        df_json = parse_excel(contents, filename)
        df = pd.read_json(io.StringIO(df_json))
        save_to_db(df)   # persist to shared DB
        return _df_to_outputs(df, filename)
    except Exception as ex:
        return (no_update, f'Erro: {ex}', *[no_update]*5)


_ACTIVE_ON  = {'background':'#ECFDF5','color':'#059669','border':'1px solid #6EE7B7',
               'borderRadius':'7px','padding':'4px 12px','cursor':'pointer',
               'fontSize':'11px','fontWeight':'600','fontFamily':'Inter,sans-serif',
               'whiteSpace':'nowrap','flexShrink':'0'}
_ACTIVE_OFF = {'background':'#F9FAFB','color':'#6B7280','border':'1px solid #E5E7EB',
               'borderRadius':'7px','padding':'4px 12px','cursor':'pointer',
               'fontSize':'11px','fontWeight':'500','fontFamily':'Inter,sans-serif',
               'whiteSpace':'nowrap','flexShrink':'0'}

@app.callback(
    Output('store-active-only',  'data'),
    Output('btn-active-only',    'style'),
    Output('btn-active-only',    'children'),
    Input('btn-active-only',     'n_clicks'),
    State('store-active-only',   'data'),
    prevent_initial_call=True,
)
def on_active_only(_, current):
    active = not (current or False)
    label  = 'Alocados agora' if not active else 'Alocados agora'
    return active, (_ACTIVE_ON if active else _ACTIVE_OFF), label


@app.callback(
    Output('store-expanded', 'data', allow_duplicate=True),
    Input('btn-expand-all', 'n_clicks'),
    prevent_initial_call=True,
)
def on_expand_all(_):
    return {}  # empty dict = all nodes default to True (expanded)


@app.callback(
    Output('store-expanded', 'data', allow_duplicate=True),
    Input('btn-collapse-all', 'n_clicks'),
    State('store-data', 'data'),
    prevent_initial_call=True,
)
def on_collapse_all(_, df_json):
    if not df_json:
        return no_update
    df = pd.read_json(io.StringIO(df_json))
    return {f'C|{v}': False for v in df['CONSULTOR'].unique()}


@app.callback(
    Output('store-expanded', 'data'),
    Input({'type': 'toggle', 'index': ALL}, 'n_clicks'),
    State('store-expanded', 'data'),
    prevent_initial_call=True,
)
def on_toggle(n_clicks_list, expanded):
    if not any((n or 0) > 0 for n in n_clicks_list):
        return no_update
    triggered = ctx.triggered_id
    if isinstance(triggered, dict):
        key = triggered.get('index', '')
        if key:
            expanded = dict(expanded or {})
            expanded[key] = not expanded.get(key, True)
            return expanded
    return no_update


@app.callback(
    Output('store-day-px', 'data'),
    Input('btn-zoom-in',  'n_clicks'),
    Input('btn-zoom-out', 'n_clicks'),
    State('store-day-px', 'data'),
    prevent_initial_call=True,
)
def on_zoom(zi, zo, day_px):
    if not ctx.triggered_id:
        return no_update
    delta = 3 if ctx.triggered_id == 'btn-zoom-in' else -3
    return max(6, min(40, (day_px or DAY_PX) + delta))


@app.callback(
    Output('f-consultor', 'value'),
    Output('f-cliente',   'value'),
    Output('f-projeto',   'value'),
    Output('f-etapa',     'value'),
    Output('f-modulo',    'value'),
    Input('btn-clear', 'n_clicks'),
    prevent_initial_call=True,
)
def on_clear(_):
    return None, None, None, None, None


_GRP_BTN_BASE = {
    'fontSize': '11px', 'fontWeight': '500', 'cursor': 'pointer',
    'borderRadius': '5px', 'padding': '2px 10px',
    'fontFamily': 'Inter, sans-serif',
}
_GRP_ACTIVE   = {**_GRP_BTN_BASE, 'background': '#EEF2FF', 'color': '#4F7FFF', 'border': '1px solid #C7D2FE'}
_GRP_INACTIVE = {**_GRP_BTN_BASE, 'background': '#F9FAFB', 'color': '#6B7280', 'border': '1px solid #E5E7EB'}

_GRP_KEYS = ['consultor', 'cliente', 'projeto', 'etapa']
_GRP_LABELS = {
    'consultor': 'Consultor',
    'cliente':   'Consultor / Cliente',
    'projeto':   'Consultor / Cliente / Projeto',
    'etapa':     'Consultor / Cliente / Projeto / Etapa',
}


@app.callback(
    Output('store-group-by', 'data'),
    Output({'type': 'grp-btn', 'index': ALL}, 'style'),
    Input({'type': 'grp-btn', 'index': ALL}, 'n_clicks'),
    State({'type': 'grp-btn', 'index': ALL}, 'id'),
    prevent_initial_call=True,
)
def on_group_by(n_clicks_list, ids):
    if not any((n or 0) > 0 for n in n_clicks_list):
        return no_update, no_update
    triggered = ctx.triggered_id
    if not isinstance(triggered, dict):
        return no_update, no_update
    selected = triggered['index']
    styles = [_GRP_ACTIVE if id_dict['index'] == selected else _GRP_INACTIVE for id_dict in ids]
    return selected, styles


@app.callback(
    Output('tree-body',        'children'),
    Output('timeline-inner',   'children'),
    Output('gantt-inner',      'children'),
    Output('store-min-date',   'data'),
    Output('col-header-label', 'children'),
    Input('store-data',        'data'),
    Input('store-expanded',    'data'),
    Input('store-day-px',      'data'),
    Input('store-group-by',    'data'),
    Input('store-active-only', 'data'),
    Input('nav-days-back',     'value'),
    Input('nav-future-months', 'value'),
    Input('f-consultor',       'value'),
    Input('f-cliente',         'value'),
    Input('f-projeto',         'value'),
    Input('f-etapa',           'value'),
    Input('f-modulo',          'value'),
    Input('store-url-consultant', 'data'),
)
def update_gantt(df_json, expanded, day_px, group_by, active_only, days_back, future_months,
                 fc, fcl, fp, fe, fm, url_consultant):
    from calendar import monthrange as mr
    from datetime import timedelta
    day_px        = day_px        or DAY_PX
    group_by      = group_by      or 'consultor'
    days_back     = int(days_back     or 7)
    future_months = int(future_months or 6)
    hdr           = _GRP_LABELS[group_by]

    # Date window: exact day range controlled by user
    today    = datetime.now().date()
    min_date = today - timedelta(days=days_back)

    cap_m    = today.month + future_months
    cap_y    = today.year + (cap_m - 1) // 12
    cap_m    = (cap_m - 1) % 12 + 1
    max_date = type(today)(cap_y, cap_m, mr(cap_y, cap_m)[1])  # last of future month

    if not df_json:
        placeholder = html.Div('Carregue uma planilha Excel (.xlsx)',
                               style={'padding': '40px 20px', 'color': '#9CA3AF',
                                      'fontSize': '13px', 'textAlign': 'center'})
        return placeholder, [], [], min_date.isoformat(), hdr

    df = pd.read_json(io.StringIO(df_json))
    for col in ['DATA_INI_PROJ','DATA_FIM_PROJ','DATA_INI_ETAPA','DATA_FIM_ETAPA']:
        df[col] = pd.to_datetime(df[col], errors='coerce')
    for col in ['HORAS_PLAN','HORAS_LIB','HORAS_APON']:
        df[col] = pd.to_numeric(df.get(col, 0), errors='coerce').fillna(0)

    # URL param consultant filter (from logged-in user passed via iframe src)
    if url_consultant and not fc:
        df = df[df['CONSULTOR'] == url_consultant]

    for field, val in [('CONSULTOR',fc),('CLIENTE',fcl),('PROJETO',fp),('ETAPA',fe)]:
        if val:
            vals = val if isinstance(val, list) else [val]
            df = df[df[field].isin(vals)]

    # Filtro de especialidade: mantém TODOS os registros do consultor que
    # tiver ao menos uma etapa na especialidade filtrada
    if fm:
        fm_vals = fm if isinstance(fm, list) else [fm]
        consultants_in_specialty = df[df['MODULO'].isin(fm_vals)]['CONSULTOR'].unique()
        df = df[df['CONSULTOR'].isin(consultants_in_specialty)]

    # Drop tasks whose etapa range falls entirely outside the visible window
    ts_min = pd.Timestamp(min_date)
    ts_max = pd.Timestamp(max_date)
    has_dates = df['DATA_INI_ETAPA'].notna() & df['DATA_FIM_ETAPA'].notna()
    out_of_window = (df['DATA_FIM_ETAPA'] < ts_min) | (df['DATA_INI_ETAPA'] > ts_max)
    df = df[~(has_dates & out_of_window)]

    if df.empty:
        msg = html.Div('Sem dados para exibir.', style={
            'padding': '40px 20px', 'color': '#9CA3AF', 'fontSize': '13px', 'textAlign': 'center',
        })
        return msg, [], [], min_date.isoformat(), hdr

    # Always color by CONSULTOR (always the root level)
    consultants = sorted(df['CONSULTOR'].unique())
    color_map   = {c: PALETTE[i % len(PALETTE)] for i, c in enumerate(consultants)}

    if active_only:
        rows = _rows_active_only(df, color_map, expanded or {})
    else:
        rows = build_rows(df, expanded or {}, color_map, group_by)

    tree_children     = [build_tree_row(r, i) for i, r in enumerate(rows)]
    timeline_children = build_timeline(min_date, max_date, day_px)
    bars_children     = build_bars(rows, min_date, max_date, day_px)

    return tree_children, timeline_children, bars_children, min_date.isoformat(), hdr


# ── Expose min_date + day_px as JS globals for hover tooltip ──
app.clientside_callback(
    """
    function(min_date_iso, day_px) {
        window._ganttMinDate = min_date_iso || '';
        window._ganttDayPx   = day_px || 18;
        return window.dash_clientside.no_update;
    }
    """,
    Output('_dummy-meta', 'children'),
    Input('store-min-date', 'data'),
    Input('store-day-px',   'data'),
)

# ── Today button (clientside scroll) ──────────────────────────
app.clientside_callback(
    """
    function(n_clicks, min_date_iso, day_px) {
        if (!n_clicks || !min_date_iso) return window.dash_clientside.no_update;
        var today = new Date();
        today.setHours(0, 0, 0, 0);
        var min_d = new Date(min_date_iso + 'T00:00:00');
        var diff  = Math.floor((today - min_d) / 86400000);
        var x     = Math.max(0, (diff - 3) * (day_px || 18));
        var g = document.getElementById('gantt-body');
        if (g) g.scrollLeft = x;
        return window.dash_clientside.no_update;
    }
    """,
    Output('_dummy-today',  'children'),
    Input('btn-today',      'n_clicks'),
    State('store-min-date', 'data'),
    State('store-day-px',   'data'),
    prevent_initial_call=True,
)


# ── Read ?consultant= URL param via clientside callback ────────
app.clientside_callback(
    """
    function() {
        var params = new URLSearchParams(window.location.search);
        return params.get('consultant') || '';
    }
    """,
    Output('store-url-consultant', 'data'),
    Input('store-url-consultant', 'id'),
)


# ── Run ───────────────────────────────────────────────────────
if __name__ == '__main__':
    _port  = int(os.environ.get('PORT', 8050))
    _debug = os.environ.get('DEBUG', '1') == '1'
    app.run(debug=_debug, host='0.0.0.0', port=_port)
