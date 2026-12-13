#!/usr/bin/env python3
"""Valida el banco de preguntas, los supuestos y el temario de Tests C1 AGE."""
import json
import pathlib
import re
import sys
import unicodedata
from collections import Counter

BASE = pathlib.Path(__file__).resolve().parent.parent


def normalizar(texto: str) -> str:
    texto = unicodedata.normalize("NFKD", texto.lower())
    texto = "".join(c for c in texto if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", " ", texto).strip()


def validar_pregunta(q, temas_validos, errores, ids, enunciados, contexto):
    qid = q.get("id", "<sin id>")
    if qid in ids:
        errores.append(f"{contexto}: id duplicado {qid}")
    ids.add(qid)
    if q.get("tema") not in temas_validos:
        errores.append(f"{qid}: tema no válido {q.get('tema')!r}")
    if not str(q.get("pregunta", "")).strip():
        errores.append(f"{qid}: pregunta vacía")
    opciones = q.get("opciones") or []
    if len(opciones) != 4 or any(not str(o).strip() for o in opciones):
        errores.append(f"{qid}: debe tener 4 opciones no vacías")
    elif len({str(o).strip() for o in opciones}) != 4:
        # Comparación exacta: opciones que solo difieren en símbolos
        # (p. ej. =SUMA(B2;B5) frente a =SUMA(B2:B5)) son distintas.
        errores.append(f"{qid}: opciones repetidas")
    if q.get("correcta") not in (0, 1, 2, 3):
        errores.append(f"{qid}: 'correcta' debe ser 0-3")
    if not str(q.get("explicacion", "")).strip():
        errores.append(f"{qid}: falta explicación")
    if not str(q.get("fuente", "")).strip():
        errores.append(f"{qid}: falta fuente")
    clave = normalizar(str(q.get("pregunta", "")))
    if clave in enunciados:
        errores.append(f"{qid}: enunciado duplicado")
    enunciados.add(clave)


def main() -> int:
    temario = json.loads((BASE / "data/temario.json").read_text(encoding="utf-8"))
    banco = json.loads((BASE / "data/banco.json").read_text(encoding="utf-8"))
    preguntas = banco["preguntas"] if isinstance(banco, dict) else banco
    supuestos_doc = json.loads((BASE / "data/supuestos.json").read_text(encoding="utf-8"))
    supuestos = supuestos_doc["supuestos"] if isinstance(supuestos_doc, dict) else supuestos_doc

    temas = [t["id"] for b in temario["bloques"] for t in b["temas"]]
    errores, ids, enunciados = [], set(), set()

    for q in preguntas:
        validar_pregunta(q, set(temas), errores, ids, enunciados, "banco")
    por_tema = Counter(q["tema"] for q in preguntas)
    for tema in temas:
        if por_tema.get(tema, 0) < 20:
            errores.append(f"Tema {tema}: solo {por_tema.get(tema, 0)} preguntas (mínimo 20)")

    total_supuestos = 0
    for s in supuestos:
        if not str(s.get("enunciado", "")).strip():
            errores.append(f"{s.get('id')}: supuesto sin enunciado")
        if len(s.get("preguntas", [])) != 20:
            errores.append(f"{s.get('id')}: debe tener 20 preguntas")
        for q in s.get("preguntas", []):
            total_supuestos += 1
            validar_pregunta(q, set(temas), errores, ids, enunciados, "supuestos")

    oficial_path = BASE / "data/examen-oficial.json"
    total_oficial = 0
    if oficial_path.exists():
        oficial = json.loads(oficial_path.read_text(encoding="utf-8"))
        for q in oficial.get("preguntas", []):
            total_oficial += 1
            validar_pregunta(q, set(temas), errores, ids, enunciados, "oficial")

    dist = Counter(q["correcta"] for q in preguntas)
    print(f"Banco: {len(preguntas)} preguntas en {len(por_tema)} temas "
          f"(mín. {min(por_tema.values())} / máx. {max(por_tema.values())} por tema)")
    print(f"Supuestos: {len(supuestos)} casos, {total_supuestos} preguntas")
    print(f"Examen oficial: {total_oficial} preguntas")
    print(f"Distribución de la respuesta correcta en el banco: {dict(sorted(dist.items()))}")
    if errores:
        print(f"\n{len(errores)} ERRORES:")
        for e in errores[:100]:
            print(" -", e)
        return 1
    print("\nValidación correcta.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
