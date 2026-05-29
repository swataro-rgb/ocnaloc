"""
Planning Backend — FastAPI + SQLAlchemy
Activity planning / scheduling API + JWT Auth
"""
import io
import os
import secrets
from datetime import datetime, timedelta
from typing import List, Optional

import pandas as pd
from fastapi import FastAPI, HTTPException, Depends, UploadFile, File, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from pydantic import BaseModel, EmailStr
from sqlalchemy import create_engine, Column, Integer, String, Float, Boolean, Text
from sqlalchemy.orm import declarative_base, sessionmaker, Session
from jose import JWTError, jwt
from passlib.context import CryptContext

# ── Security config ────────────────────────────────────────────
SECRET_KEY = os.environ.get("SECRET_KEY", secrets.token_hex(32))
ALGORITHM  = "HS256"
TOKEN_EXPIRE_HOURS = 8

pwd_ctx    = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")


# ── Database ───────────────────────────────────────────────────
# Em produção (Render): DATABASE_URL vem do env (Postgres do Neon).
# Em dev: cai no fallback SQLite local (planning.db).
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./planning.db")
# O Neon costuma fornecer URL começando com "postgres://"; SQLAlchemy 2.x
# exige "postgresql://" — convertemos automaticamente.
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql://", 1)

if DATABASE_URL.startswith("sqlite"):
    engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
else:
    engine = create_engine(DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


# ── Models ─────────────────────────────────────────────────────
ALL_APPS = ["alocacao", "planning", "consultor"]

class UserModel(Base):
    __tablename__ = "users"
    id              = Column(Integer, primary_key=True, autoincrement=True)
    email           = Column(String, unique=True, nullable=False, index=True)
    name            = Column(String, nullable=False)
    specialty       = Column(String, nullable=True)
    birthdate       = Column(String, nullable=True)   # YYYY-MM-DD
    password_hash   = Column(String, nullable=False)
    role            = Column(String, default="user")  # "user" | "admin"
    consultant_name = Column(String, nullable=True)   # matches CONSULTOR field in Excel
    allowed_apps    = Column(String, default='["alocacao","planning","consultor"]')  # JSON list
    active          = Column(Boolean, default=True)
    created_at      = Column(String)


class TaskModel(Base):
    __tablename__ = "tasks"
    id               = Column(String, primary_key=True)
    consultant       = Column(String)
    client           = Column(String)
    project          = Column(String)
    task_name        = Column(String)
    module           = Column(String, nullable=True)
    start_date       = Column(String, nullable=True)   # DATA_INI_ETAPA
    end_date         = Column(String, nullable=True)   # DATA_FIM_ETAPA
    start_date_proj  = Column(String, nullable=True)   # DATA_INI_PROJ
    end_date_proj    = Column(String, nullable=True)   # DATA_FIM_PROJ
    hours_planned    = Column(Float, default=0)        # HORAS_PLAN
    hours_released   = Column(Float, default=0)        # HORAS_LIB
    hours_logged     = Column(Float, default=0)        # HORAS_APON


class ScheduledActivityModel(Base):
    __tablename__ = "scheduled_activities"
    id               = Column(Integer, primary_key=True, autoincrement=True)
    task_id          = Column(String)
    date             = Column(String)
    start_hour       = Column(Float)
    end_hour         = Column(Float)
    hours_scheduled  = Column(Float)
    created_at       = Column(String)
    frozen           = Column(Boolean, default=False)
    completed        = Column(Boolean, default=False)


class PlanningApontamentoModel(Base):
    __tablename__ = "planning_apontamentos"
    id                    = Column(Integer, primary_key=True, autoincrement=True)
    scheduled_activity_id = Column(Integer, nullable=True)
    task_id               = Column(String, nullable=False)
    consultant            = Column(String, nullable=False)
    client                = Column(String, nullable=False)
    project               = Column(String, nullable=False)
    task_name             = Column(String, nullable=False)
    date                  = Column(String, nullable=False)   # YYYY-MM-DD
    apo_start_hour        = Column(Float, nullable=False)
    apo_end_hour          = Column(Float, nullable=False)
    hours_logged          = Column(Float, nullable=False)
    task_completed        = Column(Boolean, default=False)
    notes                 = Column(String, nullable=True)
    created_by_id         = Column(Integer, nullable=True)
    created_at            = Column(String)


class ScenarioModel(Base):
    __tablename__ = "scenarios"
    id              = Column(Integer, primary_key=True, autoincrement=True)
    name            = Column(String, nullable=False)
    consultant      = Column(String, nullable=True)   # None = todos, "Nome" = específico
    created_by_id   = Column(Integer, nullable=True)
    created_at      = Column(String)
    activities_json = Column(Text, nullable=False)    # JSON array de snapshots


class ApontamentoModel(Base):
    __tablename__ = "apontamentos"
    id                = Column(Integer, primary_key=True, autoincrement=True)
    consultant        = Column(String, nullable=False)
    date              = Column(String, nullable=False)
    activity_type     = Column(String, default="projeto")
    client            = Column(String, nullable=False)
    project           = Column(String, nullable=False)
    task_name         = Column(String, nullable=False)
    description       = Column(String, nullable=True)
    start_hour        = Column(Float, nullable=False)
    end_hour          = Column(Float, nullable=False)
    hours_realized    = Column(Float, nullable=False)
    hours_represented = Column(Float, nullable=False)
    billable          = Column(Boolean, default=True)
    created_at        = Column(String)


Base.metadata.create_all(bind=engine)

# Add frozen column to existing DB if not present
from sqlalchemy import text as _text
def _migrate_db():
    with engine.connect() as _conn:
        for sql in [
            "ALTER TABLE scheduled_activities ADD COLUMN frozen BOOLEAN DEFAULT 0",
            "ALTER TABLE scheduled_activities ADD COLUMN completed BOOLEAN DEFAULT 0",
        ]:
            try:
                _conn.execute(_text(sql))
                _conn.commit()
            except Exception:
                pass
_migrate_db()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


import json as _json

def _apps_from_model(user: "UserModel") -> list:
    if user.role == "admin":
        return ALL_APPS
    try:
        return _json.loads(user.allowed_apps or "[]")
    except Exception:
        return ALL_APPS

def _apps_to_str(apps) -> str:
    return _json.dumps(list(apps))


# ── Seed default admin ─────────────────────────────────────────
def _seed_admin(db: Session):
    if db.query(UserModel).filter(UserModel.role == "admin").count() == 0:
        db.add(UserModel(
            email         = "admin@oceantech.com",
            name          = "Administrador",
            specialty     = None,
            birthdate     = None,
            password_hash = pwd_ctx.hash("admin123"),
            role          = "admin",
            consultant_name = None,
            active        = True,
            created_at    = datetime.utcnow().isoformat(),
        ))
        db.commit()
        print("✅ Admin padrão criado: admin@oceantech.com / admin123")


with SessionLocal() as _db:
    _seed_admin(_db)


# ── JWT helpers ────────────────────────────────────────────────
def create_token(user_id: int) -> str:
    expire = datetime.utcnow() + timedelta(hours=TOKEN_EXPIRE_HOURS)
    return jwt.encode({"sub": str(user_id), "exp": expire}, SECRET_KEY, algorithm=ALGORITHM)


def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> UserModel:
    credentials_exc = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Token inválido ou expirado",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: str = payload.get("sub")
        if user_id is None:
            raise credentials_exc
    except JWTError:
        raise credentials_exc
    user = db.query(UserModel).filter(UserModel.id == int(user_id), UserModel.active == True).first()
    if user is None:
        raise credentials_exc
    return user


def require_admin(current_user: UserModel = Depends(get_current_user)) -> UserModel:
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Acesso restrito a administradores")
    return current_user


# ── App ────────────────────────────────────────────────────────
app = FastAPI(title="Planning API", version="2.0.0")

_env_origins = os.getenv("CORS_ORIGINS", "")
_origins = [
    "http://localhost:3000", "http://localhost:5173", "http://localhost:5174",
] + [o.strip() for o in _env_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Excel parsing ──────────────────────────────────────────────
FIELD_ALIASES = {
    "CONSULTOR":      ["COLABORADOR", "CONSULTOR"],
    "CLIENTE":        ["CLIENTES", "CLIENTE"],
    "PROJETO":        ["PROJETO"],
    "ETAPA":          ["TAREFA", "ETAPA"],
    "MODULO":         ["ESPECIALIDADE", "MODULO"],
    "DATA_INI_ETAPA": ["DT_INICIO_TAREFA", "DATA_INICIO_ETAPA", "DATA_INI_ETAPA", "INICIO_ETAPA", "DT_INI_ETAPA"],
    "DATA_FIM_ETAPA": ["DT_FIM_TAREFA", "DATA_FIM_ETAPA", "FIM_ETAPA"],
    "DATA_INI_PROJ":  ["DT_INICIO_PROJETO", "DATA_INICIO_PROJETO", "DATA_INI_PROJETO", "INICIO_PROJETO", "DT_INI_PROJ"],
    "DATA_FIM_PROJ":  ["DT_FIM_PROJETO", "DATA_FIM_PROJETO", "FIM_PROJETO"],
    "HORAS_PLAN":     ["HORAS_PLANEJADAS", "HORAS_PLAN"],
    "HORAS_LIB":      ["HORAS_LIBERADAS", "HORAS_LIB"],
    "HORAS_APON":     ["HORAS_APONTADAS", "HORAS_APON"],
}


def norm_col(c: str) -> str:
    return (
        str(c).strip().upper()
        .replace("Á","A").replace("Â","A").replace("À","A").replace("Ã","A")
        .replace("É","E").replace("Ê","E").replace("Í","I")
        .replace("Ó","O").replace("Ô","O").replace("Õ","O")
        .replace("Ú","U").replace("Ç","C").replace(" ","_")
    )


def _parse_date(val) -> Optional[str]:
    if val is None:
        return None
    try:
        ts = pd.Timestamp(val)
        return ts.strftime("%Y-%m-%d") if not pd.isna(ts) else None
    except Exception:
        return None


def parse_excel_bytes(content: bytes) -> List[dict]:
    raw = pd.read_excel(io.BytesIO(content), engine="openpyxl")
    raw.columns = [norm_col(c) for c in raw.columns]

    out: dict = {}
    for canon, aliases in FIELD_ALIASES.items():
        for alias in aliases:
            if alias in raw.columns:
                out[canon] = raw[alias]
                break
        if canon not in out:
            out[canon] = None

    df = pd.DataFrame(out)

    for col in ["DATA_INI_ETAPA", "DATA_FIM_ETAPA", "DATA_INI_PROJ", "DATA_FIM_PROJ"]:
        if col in df.columns:
            df[col] = pd.to_datetime(df[col], errors="coerce", dayfirst=True)
    for col in ["CONSULTOR", "CLIENTE", "PROJETO", "ETAPA", "MODULO"]:
        if col in df.columns:
            df[col] = df[col].fillna("").astype(str).str.strip()
    for col in ["HORAS_PLAN", "HORAS_LIB", "HORAS_APON"]:
        if col in df.columns:
            df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0)

    df = df[df["CONSULTOR"].notna() & (df["CONSULTOR"] != "")]

    seen: set = set()
    tasks: List[dict] = []
    for _, row in df.iterrows():
        task_id = f"{row.get('CONSULTOR','')}|{row.get('CLIENTE','')}|{row.get('PROJETO','')}|{row.get('ETAPA','')}"
        if task_id in seen:
            continue
        seen.add(task_id)

        tasks.append({
            "id":              task_id,
            "consultant":      str(row.get("CONSULTOR", "")),
            "client":          str(row.get("CLIENTE", "")),
            "project":         str(row.get("PROJETO", "")),
            "task_name":       str(row.get("ETAPA", "")),
            "module":          str(row.get("MODULO", "")) if row.get("MODULO") else None,
            "start_date":      _parse_date(row.get("DATA_INI_ETAPA")),
            "end_date":        _parse_date(row.get("DATA_FIM_ETAPA")),
            "start_date_proj": _parse_date(row.get("DATA_INI_PROJ")),
            "end_date_proj":   _parse_date(row.get("DATA_FIM_PROJ")),
            "hours_planned":   float(row.get("HORAS_PLAN", 0) or 0),
            "hours_released":  float(row.get("HORAS_LIB", 0) or 0),
            "hours_logged":    float(row.get("HORAS_APON", 0) or 0),
        })

    return tasks


# ── Pydantic schemas ───────────────────────────────────────────
class LoginRequest(BaseModel):
    email: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserOut(BaseModel):
    id: int
    email: str
    name: str
    specialty: Optional[str]
    birthdate: Optional[str]
    role: str
    consultant_name: Optional[str]
    allowed_apps: List[str]
    active: bool
    created_at: Optional[str]

    @classmethod
    def from_model(cls, user: "UserModel") -> "UserOut":
        return cls(
            id=user.id, email=user.email, name=user.name,
            specialty=user.specialty, birthdate=user.birthdate,
            role=user.role, consultant_name=user.consultant_name,
            allowed_apps=_apps_from_model(user),
            active=user.active, created_at=user.created_at,
        )

    class Config:
        from_attributes = True


class UserCreate(BaseModel):
    email: str
    name: str
    specialty: Optional[str] = None
    birthdate: Optional[str] = None
    password: str
    role: str = "user"
    consultant_name: Optional[str] = None
    allowed_apps: Optional[List[str]] = None


class UserUpdate(BaseModel):
    name: Optional[str] = None
    specialty: Optional[str] = None
    birthdate: Optional[str] = None
    role: Optional[str] = None
    consultant_name: Optional[str] = None
    allowed_apps: Optional[List[str]] = None
    active: Optional[bool] = None
    email: Optional[str] = None


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


class ApontamentoCreate(BaseModel):
    consultant:    str
    date:          str
    activity_type: str = "projeto"
    client:        str
    project:       str
    task_name:     str
    description:   Optional[str] = None
    start_hour:    float
    end_hour:      float
    billable:      bool = True


class ApontamentoUpdate(BaseModel):
    activity_type: Optional[str] = None
    client:        Optional[str] = None
    project:       Optional[str] = None
    task_name:     Optional[str] = None
    description:   Optional[str] = None
    start_hour:    Optional[float] = None
    end_hour:      Optional[float] = None
    billable:      Optional[bool] = None


class ScheduledCreate(BaseModel):
    task_id:    str
    date:       str
    start_hour: float
    end_hour:   float
    allow_delay:    bool = False
    allow_overflow: bool = False


class ScheduledUpdate(BaseModel):
    date:            str
    start_hour:      float
    end_hour:        float
    hours_scheduled: Optional[float] = None
    allow_overflow:  bool = False


# ── Auth routes ────────────────────────────────────────────────
@app.post("/api/auth/login", response_model=TokenResponse)
def login(data: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(UserModel).filter(
        UserModel.email == data.email,
        UserModel.active == True,
    ).first()
    if not user or not pwd_ctx.verify(data.password, user.password_hash):
        raise HTTPException(status_code=401, detail="E-mail ou senha incorretos")
    return {"access_token": create_token(user.id), "token_type": "bearer"}


@app.get("/api/auth/me", response_model=UserOut)
def me(current_user: UserModel = Depends(get_current_user)):
    return UserOut.from_model(current_user)


@app.post("/api/auth/change-password")
def change_password(
    data: ChangePasswordRequest,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not pwd_ctx.verify(data.current_password, current_user.password_hash):
        raise HTTPException(status_code=400, detail="Senha atual incorreta")
    if len(data.new_password) < 6:
        raise HTTPException(status_code=400, detail="Nova senha deve ter no mínimo 6 caracteres")
    current_user.password_hash = pwd_ctx.hash(data.new_password)
    db.commit()
    return {"message": "Senha alterada com sucesso"}


# ── User management routes (admin only) ───────────────────────
@app.get("/api/users", response_model=List[UserOut])
def list_users(admin: UserModel = Depends(require_admin), db: Session = Depends(get_db)):
    return [UserOut.from_model(u) for u in db.query(UserModel).order_by(UserModel.name).all()]


@app.post("/api/users", response_model=UserOut, status_code=201)
def create_user(data: UserCreate, admin: UserModel = Depends(require_admin), db: Session = Depends(get_db)):
    if db.query(UserModel).filter(UserModel.email == data.email).first():
        raise HTTPException(status_code=400, detail="E-mail já cadastrado")
    if len(data.password) < 6:
        raise HTTPException(status_code=400, detail="Senha deve ter no mínimo 6 caracteres")
    apps = data.allowed_apps if data.allowed_apps is not None else ALL_APPS
    user = UserModel(
        email           = data.email,
        name            = data.name,
        specialty       = data.specialty,
        birthdate       = data.birthdate,
        password_hash   = pwd_ctx.hash(data.password),
        role            = data.role,
        consultant_name = data.consultant_name,
        allowed_apps    = _apps_to_str(apps),
        active          = True,
        created_at      = datetime.utcnow().isoformat(),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return UserOut.from_model(user)


@app.get("/api/users/{user_id}", response_model=UserOut)
def get_user(user_id: int, admin: UserModel = Depends(require_admin), db: Session = Depends(get_db)):
    user = db.query(UserModel).filter(UserModel.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Usuário não encontrado")
    return UserOut.from_model(user)


@app.put("/api/users/{user_id}", response_model=UserOut)
def update_user(user_id: int, data: UserUpdate, admin: UserModel = Depends(require_admin), db: Session = Depends(get_db)):
    user = db.query(UserModel).filter(UserModel.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Usuário não encontrado")
    if data.email is not None:
        existing = db.query(UserModel).filter(UserModel.email == data.email, UserModel.id != user_id).first()
        if existing:
            raise HTTPException(status_code=400, detail="E-mail já em uso")
        user.email = data.email
    if data.name is not None:
        user.name = data.name
    if data.specialty is not None:
        user.specialty = data.specialty
    if data.birthdate is not None:
        user.birthdate = data.birthdate
    if data.role is not None:
        user.role = data.role
    if data.consultant_name is not None:
        user.consultant_name = data.consultant_name
    if data.allowed_apps is not None:
        user.allowed_apps = _apps_to_str(data.allowed_apps)
    if data.active is not None:
        user.active = data.active
    db.commit()
    db.refresh(user)
    return UserOut.from_model(user)


@app.post("/api/users/{user_id}/reset-password")
def reset_password(user_id: int, body: dict, admin: UserModel = Depends(require_admin), db: Session = Depends(get_db)):
    user = db.query(UserModel).filter(UserModel.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Usuário não encontrado")
    new_pw = body.get("new_password", "")
    if len(new_pw) < 6:
        raise HTTPException(status_code=400, detail="Senha deve ter no mínimo 6 caracteres")
    user.password_hash = pwd_ctx.hash(new_pw)
    db.commit()
    return {"message": "Senha redefinida com sucesso"}


@app.delete("/api/users/{user_id}")
def delete_user(user_id: int, admin: UserModel = Depends(require_admin), db: Session = Depends(get_db)):
    user = db.query(UserModel).filter(UserModel.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Usuário não encontrado")
    if user.role == "admin":
        admin_count = db.query(UserModel).filter(UserModel.role == "admin", UserModel.active == True).count()
        if admin_count <= 1:
            raise HTTPException(status_code=400, detail="Não é possível remover o único administrador")
    db.delete(user)
    db.commit()
    return {"message": "Usuário removido"}


# ── Planning routes (authenticated) ───────────────────────────
@app.post("/api/upload")
async def upload_excel(
    file: UploadFile = File(...),
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Apenas administradores podem importar planilhas")
    content = await file.read()
    try:
        tasks = parse_excel_bytes(content)
    except Exception as ex:
        raise HTTPException(400, f"Erro ao processar arquivo: {ex}")

    db.query(TaskModel).delete()
    for t in tasks:
        db.add(TaskModel(**t))
    db.commit()
    return {"message": f"{len(tasks)} tarefas carregadas", "count": len(tasks)}


@app.get("/api/tasks")
def get_tasks(
    consultant: Optional[str] = None,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from sqlalchemy import func as sqlfunc
    q = db.query(TaskModel)

    if current_user.role != "admin":
        if not current_user.consultant_name:
            return []
        q = q.filter(TaskModel.consultant == current_user.consultant_name)
    elif consultant:
        q = q.filter(TaskModel.consultant == consultant)

    tasks = q.all()

    sums = dict(
        db.query(ScheduledActivityModel.task_id,
                 sqlfunc.sum(ScheduledActivityModel.hours_scheduled))
        .group_by(ScheduledActivityModel.task_id)
        .all()
    )

    result = []
    for t in tasks:
        hs = float(sums.get(t.id, 0) or 0)
        hr = max(0.0, t.hours_planned - hs)
        result.append({
            "id":              t.id,
            "consultant":      t.consultant,
            "client":          t.client,
            "project":         t.project,
            "task_name":       t.task_name,
            "module":          t.module,
            "start_date":      t.start_date,
            "end_date":        t.end_date,
            "start_date_proj": t.start_date_proj,
            "end_date_proj":   t.end_date_proj,
            "hours_planned":   t.hours_planned,
            "hours_released":  float(t.hours_released or 0),
            "hours_logged":    float(t.hours_logged or 0),
            "hours_scheduled": hs,
            "hours_remaining": hr,
        })
    return result


@app.get("/api/consultants")
def get_consultants(
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role != "admin":
        if current_user.consultant_name:
            return [current_user.consultant_name]
        return []
    rows = db.query(TaskModel.consultant).distinct().all()
    return sorted([r[0] for r in rows if r[0]])


@app.get("/api/scheduled")
def get_scheduled(
    date_from: Optional[str] = None,
    date_to:   Optional[str] = None,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(ScheduledActivityModel)
    if current_user.role != "admin":
        if not current_user.consultant_name:
            return []
        allowed_task_ids = [
            r[0] for r in db.query(TaskModel.id)
            .filter(TaskModel.consultant == current_user.consultant_name)
            .all()
        ]
        q = q.filter(ScheduledActivityModel.task_id.in_(allowed_task_ids))
    if date_from:
        q = q.filter(ScheduledActivityModel.date >= date_from)
    if date_to:
        q = q.filter(ScheduledActivityModel.date <= date_to)
    return [
        {
            "id":              a.id,
            "task_id":         a.task_id,
            "date":            a.date,
            "start_hour":      a.start_hour,
            "end_hour":        a.end_hour,
            "hours_scheduled": a.hours_scheduled,
            "created_at":      a.created_at,
            "frozen":          bool(a.frozen),
            "completed":       bool(a.completed),
        }
        for a in q.all()
    ]


@app.post("/api/scheduled", status_code=201)
def create_scheduled(
    data: ScheduledCreate,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from sqlalchemy import func as sqlfunc
    task = db.query(TaskModel).filter(TaskModel.id == data.task_id).first()
    if not task:
        raise HTTPException(404, "Tarefa não encontrada")

    if current_user.role != "admin" and task.consultant != current_user.consultant_name:
        raise HTTPException(403, "Sem permissão para esta tarefa")

    if task.end_date and not data.allow_delay:
        task_end   = datetime.strptime(task.end_date, "%Y-%m-%d").date()
        sched_date = datetime.strptime(data.date, "%Y-%m-%d").date()
        if sched_date > task_end:
            raise HTTPException(400, f"Não é possível programar após a data fim da etapa ({task.end_date})")

    hours = _clock_to_working_hours(data.start_hour, data.end_hour)
    if hours <= 0:
        raise HTTPException(400, "Hora fim deve ser após hora início")

    already_scheduled = db.query(sqlfunc.sum(ScheduledActivityModel.hours_scheduled)) \
        .filter(ScheduledActivityModel.task_id == data.task_id).scalar() or 0.0
    available = max(0.0, task.hours_planned - already_scheduled)
    if hours > available + 0.01:
        raise HTTPException(400, f"Ultrapassa as horas planejadas. Disponível: {available:.1f}h de {task.hours_planned:.0f}h planejadas.")

    c_ids = [r[0] for r in db.query(TaskModel.id).filter(TaskModel.consultant == task.consultant).all()]
    daily_used = db.query(sqlfunc.sum(ScheduledActivityModel.hours_scheduled)) \
        .filter(ScheduledActivityModel.task_id.in_(c_ids),
                ScheduledActivityModel.date == data.date).scalar() or 0.0
    cap = 12.0 if data.allow_overflow else 8.0
    if daily_used + hours > cap + 0.01:
        if data.allow_overflow:
            raise HTTPException(400, f"Estouro de capacidade: {daily_used + hours:.1f}h no dia {data.date} (máx {cap:.0f}h com estouro de +4h).")
        else:
            raise HTTPException(400, f"Estouro de capacidade: {daily_used + hours:.1f}h no dia {data.date} (máx 8h). Ative 'Estouro de capacidade' para até 12h.")

    a = ScheduledActivityModel(
        task_id         = data.task_id,
        date            = data.date,
        start_hour      = data.start_hour,
        end_hour        = data.end_hour,
        hours_scheduled = hours,
        created_at      = datetime.utcnow().isoformat(),
        frozen          = False,
    )
    db.add(a)
    db.commit()
    db.refresh(a)
    return {
        "id":              a.id,
        "task_id":         a.task_id,
        "date":            a.date,
        "start_hour":      a.start_hour,
        "end_hour":        a.end_hour,
        "hours_scheduled": a.hours_scheduled,
        "frozen":          False,
        "completed":       False,
    }


@app.put("/api/scheduled/{activity_id}")
def update_scheduled(
    activity_id: int,
    data: ScheduledUpdate,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from sqlalchemy import func as sqlfunc
    a = db.query(ScheduledActivityModel).filter(ScheduledActivityModel.id == activity_id).first()
    if not a:
        raise HTTPException(404, "Atividade não encontrada")

    task = db.query(TaskModel).filter(TaskModel.id == a.task_id).first()
    if current_user.role != "admin" and task and task.consultant != current_user.consultant_name:
        raise HTTPException(403, "Sem permissão para esta atividade")

    if task and task.end_date:
        task_end   = datetime.strptime(task.end_date, "%Y-%m-%d").date()
        sched_date = datetime.strptime(data.date, "%Y-%m-%d").date()
        if sched_date > task_end:
            raise HTTPException(400, f"Não é possível programar após a data fim da etapa ({task.end_date})")

    working_hours = data.hours_scheduled if data.hours_scheduled is not None else _clock_to_working_hours(data.start_hour, data.end_hour)
    if working_hours <= 0:
        raise HTTPException(400, "Hora fim deve ser após hora início")

    already_scheduled = db.query(sqlfunc.sum(ScheduledActivityModel.hours_scheduled)) \
        .filter(
            ScheduledActivityModel.task_id == a.task_id,
            ScheduledActivityModel.id      != activity_id,
        ).scalar() or 0.0
    available = max(0.0, task.hours_planned - already_scheduled)
    if working_hours > available + 0.01:
        raise HTTPException(400, f"Ultrapassa as horas planejadas. Disponível: {available:.1f}h de {task.hours_planned:.0f}h planejadas.")

    c_ids = [r[0] for r in db.query(TaskModel.id).filter(TaskModel.consultant == task.consultant).all()]
    daily_used = db.query(sqlfunc.sum(ScheduledActivityModel.hours_scheduled)) \
        .filter(ScheduledActivityModel.task_id.in_(c_ids),
                ScheduledActivityModel.date == data.date,
                ScheduledActivityModel.id   != activity_id).scalar() or 0.0
    cap = 12.0 if data.allow_overflow else 8.0
    if daily_used + working_hours > cap + 0.01:
        if data.allow_overflow:
            raise HTTPException(400, f"Estouro de capacidade: {daily_used + working_hours:.1f}h no dia {data.date} (máx {cap:.0f}h com estouro de +4h).")
        else:
            raise HTTPException(400, f"Estouro de capacidade: {daily_used + working_hours:.1f}h no dia {data.date} (máx 8h). Ative 'Estouro de capacidade' para até 12h.")

    a.date            = data.date
    a.start_hour      = data.start_hour
    a.end_hour        = data.end_hour
    a.hours_scheduled = working_hours
    db.commit()
    db.refresh(a)
    return {
        "id":              a.id,
        "task_id":         a.task_id,
        "date":            a.date,
        "start_hour":      a.start_hour,
        "end_hour":        a.end_hour,
        "hours_scheduled": a.hours_scheduled,
        "frozen":          bool(a.frozen),
        "completed":       bool(a.completed),
    }


@app.delete("/api/scheduled/all")
def unschedule_all(
    consultant: Optional[str] = None,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Delete all non-frozen, non-completed scheduled activities, optionally filtered by consultant."""
    if current_user.role != "admin":
        consultant = current_user.consultant_name
    from sqlalchemy import or_, and_
    q = db.query(ScheduledActivityModel).filter(
        and_(
            or_(ScheduledActivityModel.frozen    == False, ScheduledActivityModel.frozen    == None),
            or_(ScheduledActivityModel.completed == False, ScheduledActivityModel.completed == None),
        )
    )
    if consultant:
        task_ids = [
            r[0] for r in db.query(TaskModel.id)
            .filter(TaskModel.consultant == consultant)
            .all()
        ]
        if task_ids:
            q = q.filter(ScheduledActivityModel.task_id.in_(task_ids))
        else:
            return {"message": "Nenhuma tarefa encontrada para este colaborador"}
    q.delete(synchronize_session=False)
    db.commit()
    return {"message": "Atividades não-congeladas removidas"}


@app.delete("/api/scheduled/{activity_id}")
def delete_scheduled(
    activity_id: int,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    a = db.query(ScheduledActivityModel).filter(ScheduledActivityModel.id == activity_id).first()
    if not a:
        raise HTTPException(404, "Atividade não encontrada")

    task = db.query(TaskModel).filter(TaskModel.id == a.task_id).first()
    if current_user.role != "admin" and task and task.consultant != current_user.consultant_name:
        raise HTTPException(403, "Sem permissão para esta atividade")

    db.delete(a)
    db.commit()
    return {"message": "Removido"}


@app.patch("/api/scheduled/freeze-date")
def freeze_date(
    body: dict,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Freeze or unfreeze all activities on a given date."""
    date_str = body.get("date")
    frozen   = bool(body.get("frozen", True))
    if not date_str:
        raise HTTPException(400, "date obrigatória")

    q = db.query(ScheduledActivityModel).filter(ScheduledActivityModel.date == date_str)
    if current_user.role != "admin":
        own_ids = [r[0] for r in db.query(TaskModel.id)
                   .filter(TaskModel.consultant == current_user.consultant_name).all()]
        q = q.filter(ScheduledActivityModel.task_id.in_(own_ids))
    rows = q.all()
    for a in rows:
        a.frozen = frozen
    db.commit()
    return {"date": date_str, "frozen": frozen, "count": len(rows)}


@app.patch("/api/scheduled/freeze-dates")
def freeze_dates_bulk(
    body: dict,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Freeze or unfreeze all activities on a list of dates."""
    dates  = body.get("dates", [])
    frozen = bool(body.get("frozen", True))
    if not dates:
        raise HTTPException(400, "dates obrigatório")
    own_ids = None
    if current_user.role != "admin":
        own_ids = [r[0] for r in db.query(TaskModel.id)
                   .filter(TaskModel.consultant == current_user.consultant_name).all()]
    count = 0
    for date_str in dates:
        q = db.query(ScheduledActivityModel).filter(ScheduledActivityModel.date == date_str)
        if own_ids is not None:
            q = q.filter(ScheduledActivityModel.task_id.in_(own_ids))
        for a in q.all():
            a.frozen = frozen
            count += 1
    db.commit()
    return {"frozen": frozen, "count": count}


@app.patch("/api/scheduled/{activity_id}/freeze")
def toggle_freeze(
    activity_id: int,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Toggle the frozen flag of a scheduled activity."""
    a = db.query(ScheduledActivityModel).filter(ScheduledActivityModel.id == activity_id).first()
    if not a:
        raise HTTPException(404, "Atividade não encontrada")
    if current_user.role != "admin":
        task = db.query(TaskModel).filter(TaskModel.id == a.task_id).first()
        if not task or task.consultant != current_user.consultant_name:
            raise HTTPException(403, "Sem permissão para congelar esta atividade")
    a.frozen = not bool(a.frozen)
    db.commit()
    return {"id": a.id, "frozen": bool(a.frozen)}


@app.patch("/api/scheduled/{activity_id}/complete")
def set_complete(
    activity_id: int,
    body: dict,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Marca ou desmarca todas as atividades da etapa como concluída."""
    a = db.query(ScheduledActivityModel).filter(ScheduledActivityModel.id == activity_id).first()
    if not a:
        raise HTTPException(404, "Atividade não encontrada")
    if current_user.role != "admin":
        task = db.query(TaskModel).filter(TaskModel.id == a.task_id).first()
        if not task or task.consultant != current_user.consultant_name:
            raise HTTPException(403, "Sem permissão para alterar esta atividade")
    completed = bool(body.get("completed", True))
    # Para concluir é obrigatório ter ao menos um apontamento
    if completed:
        has_apo = db.query(PlanningApontamentoModel).filter(
            PlanningApontamentoModel.task_id == a.task_id
        ).first()
        if not has_apo:
            raise HTTPException(400, "Adicione ao menos um apontamento antes de concluir a tarefa.")
    db.query(ScheduledActivityModel).filter(
        ScheduledActivityModel.task_id == a.task_id
    ).update({"completed": completed})
    db.commit()
    return {"task_id": a.task_id, "completed": completed}


# ── Planning Apontamentos ──────────────────────────────────────────────────────

def _pa_to_dict(r: PlanningApontamentoModel) -> dict:
    return {
        "id":                    r.id,
        "scheduled_activity_id": r.scheduled_activity_id,
        "task_id":               r.task_id,
        "consultant":            r.consultant,
        "client":                r.client,
        "project":               r.project,
        "task_name":             r.task_name,
        "date":                  r.date,
        "apo_start_hour":        r.apo_start_hour,
        "apo_end_hour":          r.apo_end_hour,
        "hours_logged":          r.hours_logged,
        "task_completed":        bool(r.task_completed),
        "notes":                 r.notes,
        "created_at":            r.created_at,
    }


def _clock_working_hours(start: float, end: float) -> float:
    """Calcula horas de trabalho entre start e end, descontando almoço (12-13)."""
    if end <= start:
        return 0.0
    if end <= 12 or start >= 13:
        return end - start
    pre  = max(0.0, 12.0 - start)
    post = max(0.0, end - 13.0)
    return pre + post


@app.get("/api/planning-apontamentos")
def list_planning_apontamentos(
    date_from:  Optional[str] = None,
    date_to:    Optional[str] = None,
    consultant: Optional[str] = None,
    task_id:    Optional[str] = None,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(PlanningApontamentoModel)
    if current_user.role != "admin":
        q = q.filter(PlanningApontamentoModel.consultant == current_user.consultant_name)
    elif consultant:
        q = q.filter(PlanningApontamentoModel.consultant == consultant)
    if task_id:
        q = q.filter(PlanningApontamentoModel.task_id == task_id)
    if date_from:
        q = q.filter(PlanningApontamentoModel.date >= date_from)
    if date_to:
        q = q.filter(PlanningApontamentoModel.date <= date_to)
    return [_pa_to_dict(r) for r in q.order_by(PlanningApontamentoModel.date, PlanningApontamentoModel.apo_start_hour).all()]


@app.post("/api/planning-apontamentos", status_code=201)
def create_planning_apontamento(
    body: dict,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    consultant = body.get("consultant") or ""
    if current_user.role != "admin":
        consultant = current_user.consultant_name or ""
    # Bloqueio: não permite incluir apontamento se a etapa estiver concluída
    task_id = body.get("task_id", "")
    if task_id:
        sched = db.query(ScheduledActivityModel).filter(
            ScheduledActivityModel.task_id == task_id,
            ScheduledActivityModel.completed == True,
        ).first()
        if sched:
            raise HTTPException(409, "Etapa concluída — apontamentos bloqueados. Reabra a tarefa para alterar.")
    apo_start = float(body.get("apo_start_hour", 0))
    apo_end   = float(body.get("apo_end_hour", 0))
    if apo_end <= apo_start:
        raise HTTPException(400, "apo_end_hour deve ser maior que apo_start_hour")
    hours = _clock_working_hours(apo_start, apo_end)
    r = PlanningApontamentoModel(
        scheduled_activity_id = body.get("scheduled_activity_id"),
        task_id               = body.get("task_id", ""),
        consultant            = consultant,
        client                = body.get("client", ""),
        project               = body.get("project", ""),
        task_name             = body.get("task_name", ""),
        date                  = body.get("date", ""),
        apo_start_hour        = apo_start,
        apo_end_hour          = apo_end,
        hours_logged          = round(hours, 2),
        task_completed        = bool(body.get("task_completed", False)),
        notes                 = body.get("notes"),
        created_by_id         = current_user.id,
        created_at            = datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%S"),
    )
    db.add(r)
    db.commit()
    db.refresh(r)
    return _pa_to_dict(r)


@app.put("/api/planning-apontamentos/{apo_id}")
def update_planning_apontamento(
    apo_id: int,
    body: dict,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    r = db.query(PlanningApontamentoModel).filter(PlanningApontamentoModel.id == apo_id).first()
    if not r:
        raise HTTPException(404, "Apontamento não encontrado")
    if current_user.role != "admin" and r.consultant != current_user.consultant_name:
        raise HTTPException(403, "Sem permissão")
    # Bloqueio: não permite editar se a etapa estiver concluída
    sched = db.query(ScheduledActivityModel).filter(
        ScheduledActivityModel.task_id == r.task_id,
        ScheduledActivityModel.completed == True,
    ).first()
    if sched:
        raise HTTPException(409, "Etapa concluída — apontamentos bloqueados. Reabra a tarefa para alterar.")
    apo_start = float(body.get("apo_start_hour", r.apo_start_hour))
    apo_end   = float(body.get("apo_end_hour",   r.apo_end_hour))
    if apo_end <= apo_start:
        raise HTTPException(400, "apo_end_hour deve ser maior que apo_start_hour")
    r.apo_start_hour = apo_start
    r.apo_end_hour   = apo_end
    r.hours_logged   = round(_clock_working_hours(apo_start, apo_end), 2)
    if "date" in body and body["date"]:
        r.date = body["date"]
    if "notes" in body:
        r.notes = body["notes"]
    db.commit()
    db.refresh(r)
    return _pa_to_dict(r)


@app.delete("/api/planning-apontamentos/{apo_id}")
def delete_planning_apontamento(
    apo_id: int,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    r = db.query(PlanningApontamentoModel).filter(PlanningApontamentoModel.id == apo_id).first()
    if not r:
        raise HTTPException(404, "Apontamento não encontrado")
    if current_user.role != "admin" and r.consultant != current_user.consultant_name:
        raise HTTPException(403, "Sem permissão")
    # Bloqueio: não permite excluir se a etapa estiver concluída
    sched = db.query(ScheduledActivityModel).filter(
        ScheduledActivityModel.task_id == r.task_id,
        ScheduledActivityModel.completed == True,
    ).first()
    if sched:
        raise HTTPException(409, "Etapa concluída — apontamentos bloqueados. Reabra a tarefa para alterar.")
    db.delete(r)
    db.commit()
    return {"message": "Removido"}


@app.get("/api/planning-apontamentos/export")
def export_planning_apontamentos(
    date_from:  Optional[str] = None,
    date_to:    Optional[str] = None,
    consultant: Optional[str] = None,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Exporta apontamentos em XLSX conforme filtro de data."""
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
    import io as _io

    q = db.query(PlanningApontamentoModel)
    if current_user.role != "admin":
        q = q.filter(PlanningApontamentoModel.consultant == current_user.consultant_name)
    elif consultant:
        q = q.filter(PlanningApontamentoModel.consultant == consultant)
    if date_from:
        q = q.filter(PlanningApontamentoModel.date >= date_from)
    if date_to:
        q = q.filter(PlanningApontamentoModel.date <= date_to)
    rows = q.order_by(PlanningApontamentoModel.date, PlanningApontamentoModel.consultant).all()

    wb = Workbook()
    ws = wb.active
    ws.title = "Apontamentos"

    headers = [
        "Consultor", "Cliente", "Projeto", "Etapa",
        "Data", "Hora Inicial", "Hora Final", "Total de Horas",
    ]
    header_font = Font(bold=True, color="FFFFFF", size=11)
    header_fill = PatternFill(start_color="4F46E5", end_color="4F46E5", fill_type="solid")
    thin = Side(border_style="thin", color="D1D5DB")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    center = Alignment(horizontal="center", vertical="center")

    for col, h in enumerate(headers, 1):
        c = ws.cell(row=1, column=col, value=h)
        c.font      = header_font
        c.fill      = header_fill
        c.alignment = center
        c.border    = border

    def _fmt_hour(h: float) -> str:
        hh = int(h)
        mm = int(round((h - hh) * 60))
        return f"{hh:02d}:{mm:02d}"

    def _fmt_date_br(iso: str) -> str:
        try:
            y, m, d = iso.split("-")
            return f"{d}/{m}/{y}"
        except Exception:
            return iso

    for i, r in enumerate(rows, start=2):
        ws.cell(row=i, column=1, value=r.consultant).border = border
        ws.cell(row=i, column=2, value=r.client).border = border
        ws.cell(row=i, column=3, value=r.project).border = border
        ws.cell(row=i, column=4, value=r.task_name).border = border
        c = ws.cell(row=i, column=5, value=_fmt_date_br(r.date))
        c.alignment = center; c.border = border
        c = ws.cell(row=i, column=6, value=_fmt_hour(r.apo_start_hour))
        c.alignment = center; c.border = border
        c = ws.cell(row=i, column=7, value=_fmt_hour(r.apo_end_hour))
        c.alignment = center; c.border = border
        c = ws.cell(row=i, column=8, value=round(r.hours_logged, 2))
        c.alignment = center; c.border = border
        c.number_format = "0.00"

    # Linha de total
    if rows:
        total_row = len(rows) + 2
        tc = ws.cell(row=total_row, column=7, value="TOTAL")
        tc.font = Font(bold=True); tc.alignment = Alignment(horizontal="right"); tc.border = border
        total = sum(r.hours_logged for r in rows)
        tv = ws.cell(row=total_row, column=8, value=round(total, 2))
        tv.font = Font(bold=True, color="1D4ED8")
        tv.alignment = center; tv.border = border
        tv.number_format = "0.00"

    # Larguras das colunas
    widths = [22, 22, 30, 30, 12, 13, 12, 14]
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[chr(64 + i)].width = w
    ws.freeze_panes = "A2"

    buf = _io.BytesIO()
    wb.save(buf)
    buf.seek(0)

    filename = f"apontamentos_{date_from or 'inicio'}_a_{date_to or 'fim'}.xlsx"
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ── Cenários ──────────────────────────────────────────────────────────────────

@app.get("/api/scenarios")
def list_scenarios(current_user: UserModel = Depends(get_current_user), db: Session = Depends(get_db)):
    q = db.query(ScenarioModel)
    if current_user.role != "admin":
        q = q.filter(ScenarioModel.consultant == current_user.consultant_name)
    rows = q.order_by(ScenarioModel.created_at.desc()).all()
    return [
        {
            "id":             r.id,
            "name":           r.name,
            "consultant":     r.consultant,
            "created_at":     r.created_at,
            "activity_count": len(_json.loads(r.activities_json)),
        }
        for r in rows
    ]


@app.post("/api/scenarios")
def save_scenario(body: dict, current_user: UserModel = Depends(get_current_user), db: Session = Depends(get_db)):
    name       = (body.get("name") or "").strip()
    consultant = body.get("consultant")
    activities = body.get("activities", [])
    if not name:
        raise HTTPException(400, "Nome do cenário obrigatório")
    if current_user.role != "admin":
        consultant = current_user.consultant_name
    scenario = ScenarioModel(
        name            = name,
        consultant      = consultant,
        created_by_id   = current_user.id,
        created_at      = datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%S"),
        activities_json = _json.dumps(activities),
    )
    db.add(scenario)
    db.commit()
    db.refresh(scenario)
    return {"id": scenario.id, "name": scenario.name, "consultant": scenario.consultant,
            "created_at": scenario.created_at, "activity_count": len(activities)}


@app.delete("/api/scenarios/{scenario_id}")
def delete_scenario(scenario_id: int, current_user: UserModel = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.query(ScenarioModel).filter(ScenarioModel.id == scenario_id).first()
    if not row:
        raise HTTPException(404, "Cenário não encontrado")
    if current_user.role != "admin" and row.consultant != current_user.consultant_name:
        raise HTTPException(403, "Sem permissão para excluir este cenário")
    db.delete(row)
    db.commit()
    return {"message": "Cenário excluído"}


@app.post("/api/scenarios/{scenario_id}/load")
def load_scenario(scenario_id: int, current_user: UserModel = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.query(ScenarioModel).filter(ScenarioModel.id == scenario_id).first()
    if not row:
        raise HTTPException(404, "Cenário não encontrado")
    if current_user.role != "admin" and row.consultant != current_user.consultant_name:
        raise HTTPException(403, "Sem permissão para carregar este cenário")
    activities = _json.loads(row.activities_json)

    # Deleta atividades do escopo do cenário
    if row.consultant:
        task_ids = [r[0] for r in db.query(TaskModel.id)
                    .filter(TaskModel.consultant == row.consultant).all()]
        if task_ids:
            db.query(ScheduledActivityModel).filter(
                ScheduledActivityModel.task_id.in_(task_ids)
            ).delete(synchronize_session=False)
    else:
        db.query(ScheduledActivityModel).delete(synchronize_session=False)

    # Restaura as atividades salvas
    now = datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%S")
    for a in activities:
        db.add(ScheduledActivityModel(
            task_id        = a["task_id"],
            date           = a["date"],
            start_hour     = a["start_hour"],
            end_hour       = a["end_hour"],
            hours_scheduled= a["hours_scheduled"],
            frozen         = bool(a.get("frozen", False)),
            created_at     = now,
        ))
    db.commit()
    return {"message": "Cenário carregado", "count": len(activities)}


def _working_to_clock(offset: float) -> float:
    """Map accumulated working-hour offset to clock hour, skipping 12-13 lunch.
    0→8:00, 4→12:00, 4+→13:00, 8→17:00. Overflow beyond 8 goes past 17:00."""
    if offset <= 4.0:
        return 8.0 + offset
    if offset <= 8.0:
        return 13.0 + (offset - 4.0)
    return 17.0 + (offset - 8.0)


def _clock_to_working_hours(start: float, end: float) -> float:
    """Working hours in [start, end] excluding the 12:00–13:00 lunch break."""
    if end <= 12.0 or start >= 13.0:
        return end - start
    pre  = max(0.0, 12.0 - start)
    post = max(0.0, end  - 13.0)
    return pre + post


def _collect_existing(db, consultant_filter=None):
    """Return (task_scheduled, day_used_all) without deleting anything.

    task_scheduled  – {task_id: hours} for tasks belonging to consultant_filter
                      (or all tasks when consultant_filter is None).
    day_used_all    – {consultant: {date_str: hours}} summed across ALL activities
                      so each consultant's day capacity is respected.
    """
    all_tasks   = db.query(TaskModel).all()
    task_lookup = {t.id: t for t in all_tasks}

    task_scheduled: dict = {}
    day_used_all:   dict = {}

    for act in db.query(ScheduledActivityModel).all():
        task = task_lookup.get(act.task_id)
        if not task or not task.consultant:
            continue

        # day capacity — track all consultants
        c_map = day_used_all.setdefault(task.consultant, {})
        c_map[act.date] = c_map.get(act.date, 0.0) + act.hours_scheduled

        # task hours — only for the filtered consultant (or all)
        if consultant_filter and task.consultant != consultant_filter:
            continue
        task_scheduled[act.task_id] = task_scheduled.get(act.task_id, 0.0) + act.hours_scheduled

    return task_scheduled, day_used_all


def _working_days_between(start_d, end_d):
    """Return list of working-day date strings between start_d and end_d (inclusive)."""
    from datetime import timedelta
    days = []
    d = start_d
    while d <= end_d:
        if d.weekday() < 5:
            days.append(d.strftime("%Y-%m-%d"))
        d += timedelta(days=1)
    return days


def _count_working_days(start_d, end_d):
    """Count working days in [start_d, end_d]."""
    if end_d < start_d:
        return 0
    return len(_working_days_between(start_d, end_d))


def _delete_and_collect_kept(db, start_dt, consultant_filter, start_date_str):
    """Delete non-frozen activities from start_date onwards (optionally filtered by consultant).
    Returns dict of {task_id: kept_hours} for frozen/pre-start-date activities."""
    from sqlalchemy import or_ as _or_, func as sqlfunc
    q_del = db.query(ScheduledActivityModel).filter(
        ScheduledActivityModel.date >= start_date_str,
        _or_(
            ScheduledActivityModel.frozen == False,
            ScheduledActivityModel.frozen == None,
        ),
    )
    if consultant_filter:
        cids = [r[0] for r in db.query(TaskModel.id).filter(TaskModel.consultant == consultant_filter).all()]
        q_del = q_del.filter(ScheduledActivityModel.task_id.in_(cids))
    q_del.delete(synchronize_session=False)
    db.flush()

    kept_rows = (
        db.query(ScheduledActivityModel.task_id, sqlfunc.sum(ScheduledActivityModel.hours_scheduled))
        .filter(
            (ScheduledActivityModel.date < start_date_str) |
            (ScheduledActivityModel.frozen == True)
        )
        .group_by(ScheduledActivityModel.task_id)
        .all()
    )
    return {tid: float(h or 0) for tid, h in kept_rows}


def _frozen_day_hours(db):
    """Return {consultant: {date_str: hours}} for frozen activities."""
    from collections import defaultdict
    all_tasks   = db.query(TaskModel).all()
    task_lookup = {t.id: t for t in all_tasks}
    frozen_rows = db.query(ScheduledActivityModel).filter(ScheduledActivityModel.frozen == True).all()
    result = defaultdict(lambda: defaultdict(float))
    for fa in frozen_rows:
        t = task_lookup.get(fa.task_id)
        if t and t.consultant:
            result[t.consultant][fa.date] += fa.hours_scheduled
    return result


def _distribute_day(active, task_rem, task_end_map, frozen_used, cur_str, forward: bool, allow_overflow: bool = False):
    """
    Distribute tasks for ONE working day. Updates task_rem in place.
    Returns list of (task_id, hours) — integer hours.

    Rules:
    1. Single active task: min(int(remaining), available_int).
    2. Multiple tasks, all fit within capacity: schedule each fully (floor).
    3. Multiple tasks exceed capacity:
       a. Urgent tasks (1 working day left before deadline) get priority, capped at available.
       b. Remaining capacity → proportional (largest-remainder integer rounding).
    allow_overflow=True raises cap from 8h to 12h per day (+4h overflow).
    """
    cap_hours     = 12.0 if allow_overflow else 8.0
    available_int = max(0, int(cap_hours - frozen_used))
    active        = [t for t in active if int(task_rem.get(t["id"], 0)) >= 1]
    if not active or available_int < 1:
        return []

    result = []

    # ── Case 1: single task ─────────────────────────────────────────
    if len(active) == 1:
        t = active[0]
        h = min(int(task_rem[t["id"]]), available_int)
        if h >= 1:
            result.append((t["id"], h))
            task_rem[t["id"]] = max(0.0, task_rem[t["id"]] - h)
        return result

    # ── Case 2: multiple tasks, all fit ────────────────────────────
    total_needed = sum(int(task_rem[t["id"]]) for t in active)
    if total_needed <= available_int:
        for t in active:
            h = int(task_rem[t["id"]])
            if h >= 1:
                result.append((t["id"], h))
                task_rem[t["id"]] = max(0.0, task_rem[t["id"]] - h)
        return result

    # ── Case 3: capacity exceeded — urgent first, capped ───────────
    cur_date = datetime.strptime(cur_str, "%Y-%m-%d").date()
    urgent, normal = [], []
    for t in active:
        end = task_end_map.get(t["id"])
        dl  = _count_working_days(cur_date, end) if end else 9999
        (urgent if dl <= 1 else normal).append(t)

    used_by_urgent = 0
    for t in urgent:
        room = available_int - used_by_urgent
        if room < 1:
            break
        h = min(int(task_rem[t["id"]]), room)
        if h >= 1:
            result.append((t["id"], h))
            used_by_urgent += h
            task_rem[t["id"]] = max(0.0, task_rem[t["id"]] - h)

    cap = available_int - used_by_urgent
    if not normal or cap < 1:
        return result

    total_normal_int = sum(int(task_rem[t["id"]]) for t in normal)
    if total_normal_int < 1:
        return result

    # All normal tasks fit in remaining cap
    if total_normal_int <= cap:
        for t in normal:
            h = int(task_rem[t["id"]])
            if h >= 1:
                result.append((t["id"], h))
                task_rem[t["id"]] = max(0.0, task_rem[t["id"]] - h)
        return result

    # Proportional — largest-remainder integer rounding
    shares_raw = [(t["id"], (int(task_rem[t["id"]]) / total_normal_int) * cap) for t in normal]
    floored    = [(tid, int(s), s - int(s)) for tid, s in shares_raw]
    total_f    = sum(f for _, f, _ in floored)
    extra      = cap - total_f
    by_frac    = sorted(floored, key=lambda x: -x[2])
    alloc      = {tid: f for tid, f, _ in floored}
    for i in range(max(0, min(extra, len(by_frac)))):
        alloc[by_frac[i][0]] += 1

    for t in normal:
        h = alloc.get(t["id"], 0)
        if h >= 1:
            result.append((t["id"], h))
            task_rem[t["id"]] = max(0.0, task_rem[t["id"]] - h)

    return result


@app.post("/api/scheduled/auto-forward")
def auto_schedule_forward(
    body: dict,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Forward scheduling from start_date.
    Iterates working days forward from earliest task start_date.
    - If all active tasks for a day fit within 8h capacity: schedules them ALL fully (no spreading).
    - When capacity is exceeded: urgent tasks (last working day before end_date) get priority,
      remaining capacity splits proportionally among others.
    - allow_delay=True: tasks may go past their end_date (keeps 8h/day limit).
    - allow_delay=False: tasks that would miss their deadline exceed 8h on their last day.
    """
    from datetime import timedelta
    from collections import defaultdict as _dd

    start_date_str    = body.get("start_date") or datetime.utcnow().strftime("%Y-%m-%d")
    consultant_filter = body.get("consultant")
    if current_user.role != "admin":
        consultant_filter = current_user.consultant_name
    allow_delay       = bool(body.get("allow_delay", False))
    allow_overflow    = bool(body.get("allow_overflow", False))

    try:
        start_dt = datetime.strptime(start_date_str, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(400, "start_date inválida")

    task_scheduled, day_used_all = _collect_existing(db, consultant_filter)
    all_tasks = db.query(TaskModel).all()
    task_lookup_fw = {t.id: t for t in all_tasks}

    consultant_tasks = _dd(list)
    for t in all_tasks:
        if consultant_filter and t.consultant != consultant_filter:
            continue
        if not t.consultant:
            continue
        if task_scheduled.get(t.id, 0.0) > 0.001:   # already has scheduled activities
            continue
        remaining = t.hours_planned
        if remaining < 0.001:
            continue
        task_start = datetime.strptime(t.start_date, "%Y-%m-%d").date() if t.start_date else start_dt
        task_end   = datetime.strptime(t.end_date,   "%Y-%m-%d").date() if t.end_date   else None
        consultant_tasks[t.consultant].append({
            "id":    t.id,
            "start": max(task_start, start_dt),
            "end":   task_end,
        })

    new_activities = []

    for consultant, ctasks in consultant_tasks.items():
        if not ctasks:
            continue

        task_rem   = {}
        task_end_m = {}
        for t in ctasks:
            orig = task_lookup_fw.get(t["id"])
            if orig:
                task_rem[t["id"]] = orig.hours_planned
            task_end_m[t["id"]] = t["end"]

        earliest   = min(t["start"] for t in ctasks)
        latest_end = max((t["end"] for t in ctasks if t["end"]), default=None)
        horizon    = (latest_end or start_dt) + timedelta(days=252)

        day_used = dict(day_used_all.get(consultant, {}))

        cur     = earliest
        max_iter = 600
        icount   = 0
        while cur <= horizon and icount < max_iter:
            icount += 1
            if cur.weekday() >= 5:
                cur += timedelta(days=1)
                continue
            if all(r < 0.001 for r in task_rem.values()):
                break

            cur_str = cur.strftime("%Y-%m-%d")
            cur += timedelta(days=1)

            active = [t for t in ctasks
                      if task_rem.get(t["id"], 0) >= 0.001
                      and t["start"] <= datetime.strptime(cur_str, "%Y-%m-%d").date()
                      and (allow_delay or t["end"] is None or t["end"] >= datetime.strptime(cur_str, "%Y-%m-%d").date())]
            if not active:
                continue

            frozen_used = day_used.get(cur_str, 0.0)
            slots = _distribute_day(active, task_rem, task_end_m, frozen_used, cur_str, forward=True, allow_overflow=allow_overflow)

            slot_offset = frozen_used   # working-hour offset (0-8 range)
            for task_id, h in slots:
                s = _working_to_clock(slot_offset)
                e = _working_to_clock(slot_offset + h)
                new_activities.append(ScheduledActivityModel(
                    task_id=task_id, date=cur_str,
                    start_hour=s, end_hour=e,
                    hours_scheduled=h,
                    created_at=datetime.utcnow().isoformat(), frozen=False,
                ))
                slot_offset += h

            day_used[cur_str] = slot_offset

    db.bulk_save_objects(new_activities)
    db.commit()
    return {"created": len(new_activities), "start_date": start_date_str}


@app.post("/api/scheduled/auto-earliest")
def auto_schedule_earliest(
    body: dict,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Earliest-first scheduling: ignores individual task start_dates,
    schedules everything as early as possible starting from start_date.
    Priority: late tasks (start_date already passed) first, then least lead time.
    Within each day activities are ordered by (client, project).
    """
    from datetime import timedelta
    from collections import defaultdict as _dd

    start_date_str    = body.get("start_date") or datetime.utcnow().strftime("%Y-%m-%d")
    consultant_filter = body.get("consultant")
    if current_user.role != "admin":
        consultant_filter = current_user.consultant_name
    allow_delay       = bool(body.get("allow_delay", False))
    allow_overflow    = bool(body.get("allow_overflow", False))

    try:
        start_dt = datetime.strptime(start_date_str, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(400, "start_date inválida")

    task_scheduled, day_used_all = _collect_existing(db, consultant_filter)
    all_tasks   = db.query(TaskModel).all()
    task_lookup = {t.id: t for t in all_tasks}

    _FAR_DATE = datetime(9999, 12, 31).date()

    def _earliest_prio(ct):
        """Sort key: late tasks first (start_date asc), then least lead time, then end_date asc."""
        orig = task_lookup.get(ct["id"])
        sd = datetime.strptime(orig.start_date, "%Y-%m-%d").date() if orig and orig.start_date else start_dt
        ed = datetime.strptime(orig.end_date,   "%Y-%m-%d").date() if orig and orig.end_date   else _FAR_DATE
        return (sd, ed)

    consultant_tasks = _dd(list)
    for t in all_tasks:
        if consultant_filter and t.consultant != consultant_filter:
            continue
        if not t.consultant:
            continue
        if task_scheduled.get(t.id, 0.0) > 0.001:   # already has scheduled activities
            continue
        remaining = t.hours_planned
        if remaining < 0.001:
            continue
        task_end = datetime.strptime(t.end_date, "%Y-%m-%d").date() if t.end_date else None
        consultant_tasks[t.consultant].append({
            "id":    t.id,
            "start": start_dt,   # ignore individual start_date — schedule as early as possible
            "end":   task_end,
        })

    new_activities = []

    for consultant, ctasks in consultant_tasks.items():
        if not ctasks:
            continue

        # Priority: late tasks first, then least lead time, then nearest deadline
        ctasks = sorted(ctasks, key=_earliest_prio)

        task_rem   = {}
        task_end_m = {}
        for t in ctasks:
            orig = task_lookup.get(t["id"])
            if orig:
                task_rem[t["id"]] = orig.hours_planned
            task_end_m[t["id"]] = t["end"]

        latest_end = max((t["end"] for t in ctasks if t["end"]), default=None)
        horizon    = (latest_end or start_dt) + timedelta(days=252)

        day_used = dict(day_used_all.get(consultant, {}))

        cur      = start_dt
        max_iter = 600
        icount   = 0
        while cur <= horizon and icount < max_iter:
            icount += 1
            if cur.weekday() >= 5:
                cur += timedelta(days=1)
                continue
            if all(r < 0.001 for r in task_rem.values()):
                break

            cur_str = cur.strftime("%Y-%m-%d")
            cur += timedelta(days=1)

            active = [t for t in ctasks
                      if task_rem.get(t["id"], 0) >= 0.001
                      and (allow_delay or t["end"] is None or t["end"] >= datetime.strptime(cur_str, "%Y-%m-%d").date())]
            if not active:
                continue

            frozen_used = day_used.get(cur_str, 0.0)
            slots = _distribute_day(active, task_rem, task_end_m, frozen_used, cur_str, forward=True, allow_overflow=allow_overflow)

            # Sort slots within the day by (client, project) for consistent ordering
            slots = sorted(slots, key=lambda x: (
                task_lookup[x[0]].client  or '' if x[0] in task_lookup else '',
                task_lookup[x[0]].project or '' if x[0] in task_lookup else '',
            ))

            slot_offset = frozen_used
            for task_id, h in slots:
                s = _working_to_clock(slot_offset)
                e = _working_to_clock(slot_offset + h)
                new_activities.append(ScheduledActivityModel(
                    task_id=task_id, date=cur_str,
                    start_hour=s, end_hour=e,
                    hours_scheduled=h,
                    created_at=datetime.utcnow().isoformat(), frozen=False,
                ))
                slot_offset += h

            day_used[cur_str] = slot_offset

    db.bulk_save_objects(new_activities)
    db.commit()
    return {"created": len(new_activities), "start_date": start_date_str}


@app.post("/api/scheduled/auto-backward")
def auto_schedule_backward(
    body: dict,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Backward scheduling from end_date.
    Iterates working days backward from latest task end_date.
    Same fill-fully-first / proportional-split logic as auto-forward.
    - allow_delay=True: tasks may go before their start_date (keeps 8h/day limit).
    - allow_delay=False: urgent tasks (first working day at start_date) may exceed 8h.
    """
    from datetime import timedelta
    from collections import defaultdict as _dd

    start_date_str    = body.get("start_date") or datetime.utcnow().strftime("%Y-%m-%d")
    consultant_filter = body.get("consultant")
    if current_user.role != "admin":
        consultant_filter = current_user.consultant_name
    allow_delay       = bool(body.get("allow_delay", False))
    allow_overflow    = bool(body.get("allow_overflow", False))

    try:
        start_dt = datetime.strptime(start_date_str, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(400, "start_date inválida")

    task_scheduled, day_used_all = _collect_existing(db, consultant_filter)
    all_tasks = db.query(TaskModel).all()
    task_lookup_bw = {t.id: t for t in all_tasks}

    consultant_tasks = _dd(list)
    for t in all_tasks:
        if consultant_filter and t.consultant != consultant_filter:
            continue
        if not t.consultant:
            continue
        if task_scheduled.get(t.id, 0.0) > 0.001:   # already has scheduled activities
            continue
        remaining = t.hours_planned
        if remaining < 0.001:
            continue
        task_start = datetime.strptime(t.start_date, "%Y-%m-%d").date() if t.start_date else start_dt
        task_end   = datetime.strptime(t.end_date,   "%Y-%m-%d").date() if t.end_date   else None
        consultant_tasks[t.consultant].append({
            "id":    t.id,
            "start": max(task_start, start_dt),
            "end":   task_end,
        })

    new_activities = []

    for consultant, ctasks in consultant_tasks.items():
        if not ctasks:
            continue

        task_rem   = {}
        task_end_m = {}
        for t in ctasks:
            orig = task_lookup_bw.get(t["id"])
            if orig:
                task_rem[t["id"]] = orig.hours_planned
            task_end_m[t["id"]] = t["end"]

        latest_end     = max((t["end"] for t in ctasks if t["end"]), default=start_dt)
        earliest_bound = start_dt

        # Per-consultant day tracking
        day_used = dict(day_used_all.get(consultant, {}))

        # Per-consultant day slots (prevents cross-consultant hour stacking)
        day_slots_map: dict = {}

        cur      = latest_end
        max_iter = 600
        icount   = 0
        while cur >= earliest_bound and icount < max_iter:
            icount += 1
            if cur.weekday() >= 5:
                cur -= timedelta(days=1)
                continue
            if all(int(r) < 1 for r in task_rem.values()):
                break

            cur_str      = cur.strftime("%Y-%m-%d")
            cur         -= timedelta(days=1)
            cur_date_obj = datetime.strptime(cur_str, "%Y-%m-%d").date()

            active = [t for t in ctasks
                      if int(task_rem.get(t["id"], 0)) >= 1
                      and (t["end"] is None or t["end"] >= cur_date_obj)
                      and (allow_delay or t["start"] <= cur_date_obj)]
            if not active:
                continue

            frozen_used = day_used.get(cur_str, 0.0)
            active_aug  = [dict(t, start=t["start"]) for t in active]
            slots       = _distribute_day(active_aug, task_rem, task_end_m, frozen_used, cur_str, forward=True, allow_overflow=allow_overflow)

            if slots:
                day_slots_map.setdefault(cur_str, []).extend(slots)
            day_used[cur_str] = frozen_used + sum(h for _, h in slots)

        # Build ORM objects for this consultant (clock hours via _working_to_clock)
        day_cursor: dict = {}  # day_str -> working-hour offset
        for day_str in sorted(day_slots_map.keys()):
            items        = day_slots_map[day_str]
            slot_offset  = day_cursor.get(day_str, day_used_all.get(consultant, {}).get(day_str, 0.0))
            for task_id, h in items:
                s = _working_to_clock(slot_offset)
                e = _working_to_clock(slot_offset + h)
                new_activities.append(ScheduledActivityModel(
                    task_id=task_id, date=day_str,
                    start_hour=s, end_hour=e,
                    hours_scheduled=h,
                    created_at=datetime.utcnow().isoformat(), frozen=False,
                ))
                slot_offset += h
            day_cursor[day_str] = slot_offset

    db.bulk_save_objects(new_activities)
    db.commit()
    return {"created": len(new_activities), "start_date": start_date_str}


@app.post("/api/scheduled/auto")
def auto_schedule(
    body: dict,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Backward scheduling from deadline. For each task (most-urgent first):
    - Fill working days backwards from end_date at ≤8h/day.
    - If the task cannot fit at 8h/day before its deadline, distribute hours
      evenly across all available working days so ALL hours land by end_date.
    - Activities are NEVER placed after end_date.
    - Tasks whose deadline is before start_date are skipped.
    Frozen activities are preserved.
    """
    from datetime import timedelta
    from collections import defaultdict
    from sqlalchemy import func as sqlfunc

    start_date_str    = body.get("start_date", "2026-05-01")
    consultant_filter = body.get("consultant")   # optional: restrict to one consultant
    if current_user.role != "admin":
        consultant_filter = current_user.consultant_name

    try:
        start_dt = datetime.strptime(start_date_str, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(400, "start_date inválida")

    from sqlalchemy import or_ as _or_
    # Delete non-frozen activities from start_date onwards (filtered by consultant if given)
    q_del = db.query(ScheduledActivityModel).filter(
        ScheduledActivityModel.date >= start_date_str,
        _or_(
            ScheduledActivityModel.frozen == False,
            ScheduledActivityModel.frozen == None,
        ),
    )
    if consultant_filter:
        cids = [
            r[0] for r in db.query(TaskModel.id)
            .filter(TaskModel.consultant == consultant_filter).all()
        ]
        q_del = q_del.filter(ScheduledActivityModel.task_id.in_(cids))
    q_del.delete(synchronize_session=False)
    db.flush()

    # Hours already locked per task (before start_date + frozen)
    kept_rows = (
        db.query(
            ScheduledActivityModel.task_id,
            sqlfunc.sum(ScheduledActivityModel.hours_scheduled),
        )
        .filter(
            (ScheduledActivityModel.date < start_date_str) |
            (ScheduledActivityModel.frozen == True)
        )
        .group_by(ScheduledActivityModel.task_id)
        .all()
    )
    kept: dict = {tid: float(h or 0) for tid, h in kept_rows}

    # Frozen hours already occupying each day per consultant
    frozen_rows = db.query(ScheduledActivityModel).filter(ScheduledActivityModel.frozen == True).all()
    all_tasks   = db.query(TaskModel).all()
    task_lookup = {t.id: t for t in all_tasks}

    frozen_consultant_day: dict = defaultdict(lambda: defaultdict(float))
    for fa in frozen_rows:
        t = task_lookup.get(fa.task_id)
        if t and t.consultant:
            frozen_consultant_day[t.consultant][fa.date] += fa.hours_scheduled

    # Build per-consultant task queues
    consultant_tasks: dict = defaultdict(list)
    for t in all_tasks:
        if consultant_filter and t.consultant != consultant_filter:
            continue
        if not t.end_date or not t.consultant:
            continue
        remaining = max(0.0, t.hours_planned - kept.get(t.id, 0.0))
        if remaining > 0.001:
            consultant_tasks[t.consultant].append({
                "id":        t.id,
                "end_date":  t.end_date,
                "remaining": remaining,
            })

    for ctasks in consultant_tasks.values():
        ctasks.sort(key=lambda x: x["end_date"])   # most urgent first

    new_activities = []

    for consultant, ctasks in consultant_tasks.items():
        day_used: dict = dict(frozen_consultant_day[consultant])

        def _schedule(task_id: str, day_str: str, hours: float):
            used  = day_used.get(day_str, 0.0)
            start = 8.0 + used
            new_activities.append(ScheduledActivityModel(
                task_id         = task_id,
                date            = day_str,
                start_hour      = start,
                end_hour        = start + hours,
                hours_scheduled = hours,
                created_at      = datetime.utcnow().isoformat(),
                frozen          = False,
            ))
            day_used[day_str] = used + hours

        for task in ctasks:
            remaining = task["remaining"]
            task_id   = task["id"]

            try:
                end_dt = datetime.strptime(task["end_date"], "%Y-%m-%d").date()
            except ValueError:
                continue

            if end_dt < start_dt:
                continue   # deadline already passed

            # Working days backward from end_dt to start_dt (inclusive)
            work_days_back: list = []
            d = end_dt
            while d >= start_dt:
                if d.weekday() < 5:
                    work_days_back.append(d.strftime("%Y-%m-%d"))
                d -= timedelta(days=1)

            if not work_days_back:
                continue

            # Can all hours fit at ≤8h/day?
            avail_8h = sum(
                max(0.0, 8.0 - day_used.get(d, 0.0)) for d in work_days_back
            )

            if remaining <= avail_8h + 0.001:
                # Normal backward fill: at most 8h/day
                for d in work_days_back:
                    if remaining <= 0.001:
                        break
                    space = max(0.0, 8.0 - day_used.get(d, 0.0))
                    if space > 0.001:
                        h = min(remaining, space)
                        _schedule(task_id, d, h)
                        remaining -= h
            else:
                # Must exceed 8h/day — distribute evenly to meet deadline
                n = len(work_days_back)
                for i, d in enumerate(work_days_back):
                    if remaining <= 0.001:
                        break
                    days_left = n - i
                    h = remaining / days_left    # even share of what's left
                    _schedule(task_id, d, h)
                    remaining -= h

    db.bulk_save_objects(new_activities)
    db.commit()
    return {"created": len(new_activities), "start_date": start_date_str}


# ── Apontamento routes ────────────────────────────────────────
def _apo_to_dict(a: ApontamentoModel) -> dict:
    return {
        "id":                a.id,
        "consultant":        a.consultant,
        "date":              a.date,
        "activity_type":     a.activity_type,
        "client":            a.client,
        "project":           a.project,
        "task_name":         a.task_name,
        "description":       a.description,
        "start_hour":        a.start_hour,
        "end_hour":          a.end_hour,
        "hours_realized":    a.hours_realized,
        "hours_represented": a.hours_represented,
        "billable":          bool(a.billable),
        "created_at":        a.created_at or "",
    }


@app.get("/api/apontamentos")
def get_apontamentos(
    date:       Optional[str] = None,
    date_from:  Optional[str] = None,
    date_to:    Optional[str] = None,
    consultant: Optional[str] = None,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(ApontamentoModel)
    if current_user.role != "admin":
        q = q.filter(ApontamentoModel.consultant == current_user.consultant_name)
    elif consultant:
        q = q.filter(ApontamentoModel.consultant == consultant)
    if date:      q = q.filter(ApontamentoModel.date == date)
    if date_from: q = q.filter(ApontamentoModel.date >= date_from)
    if date_to:   q = q.filter(ApontamentoModel.date <= date_to)
    return [_apo_to_dict(a) for a in q.order_by(ApontamentoModel.date, ApontamentoModel.start_hour).all()]


@app.post("/api/apontamentos", status_code=201)
def create_apontamento(
    data: ApontamentoCreate,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role != "admin" and data.consultant != current_user.consultant_name:
        raise HTTPException(403, "Sem permissão para apontar por outro consultor")
    if data.end_hour <= data.start_hour:
        raise HTTPException(400, "Hora fim deve ser após hora início")

    realized    = round(data.end_hour - data.start_hour, 4)
    represented = round(realized * 1.20, 4)

    a = ApontamentoModel(
        consultant        = data.consultant,
        date              = data.date,
        activity_type     = data.activity_type,
        client            = data.client,
        project           = data.project,
        task_name         = data.task_name,
        description       = data.description,
        start_hour        = data.start_hour,
        end_hour          = data.end_hour,
        hours_realized    = realized,
        hours_represented = represented,
        billable          = data.billable,
        created_at        = datetime.utcnow().isoformat(),
    )
    db.add(a)
    db.commit()
    db.refresh(a)
    return _apo_to_dict(a)


@app.put("/api/apontamentos/{apo_id}")
def update_apontamento(
    apo_id: int,
    data: ApontamentoUpdate,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    a = db.query(ApontamentoModel).filter(ApontamentoModel.id == apo_id).first()
    if not a:
        raise HTTPException(404, "Apontamento não encontrado")
    if current_user.role != "admin" and a.consultant != current_user.consultant_name:
        raise HTTPException(403, "Sem permissão para editar este apontamento")

    if data.activity_type is not None: a.activity_type = data.activity_type
    if data.client        is not None: a.client        = data.client
    if data.project       is not None: a.project       = data.project
    if data.task_name     is not None: a.task_name     = data.task_name
    if data.description   is not None: a.description   = data.description
    if data.billable      is not None: a.billable      = data.billable
    if data.start_hour    is not None: a.start_hour    = data.start_hour
    if data.end_hour      is not None: a.end_hour      = data.end_hour

    if a.end_hour <= a.start_hour:
        raise HTTPException(400, "Hora fim deve ser após hora início")

    a.hours_realized    = round(a.end_hour - a.start_hour, 4)
    a.hours_represented = round(a.hours_realized * 1.20, 4)

    db.commit()
    db.refresh(a)
    return _apo_to_dict(a)


@app.delete("/api/apontamentos/{apo_id}")
def delete_apontamento(
    apo_id: int,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    a = db.query(ApontamentoModel).filter(ApontamentoModel.id == apo_id).first()
    if not a:
        raise HTTPException(404, "Apontamento não encontrado")
    if current_user.role != "admin" and a.consultant != current_user.consultant_name:
        raise HTTPException(403, "Sem permissão para remover este apontamento")
    db.delete(a)
    db.commit()
    return {"message": "Apontamento removido"}


# ── Serve React build in production ───────────────────────────
FRONTEND_BUILD = os.path.join(os.path.dirname(__file__), "frontend", "dist")
if os.path.isdir(FRONTEND_BUILD):
    app.mount("/assets", StaticFiles(directory=os.path.join(FRONTEND_BUILD, "assets")), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str):
        index = os.path.join(FRONTEND_BUILD, "index.html")
        return FileResponse(index)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8051, reload=True)
