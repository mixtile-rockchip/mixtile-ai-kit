"""Keep the native MiniLM graph open for a Smart search session."""
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "devkit/rknn/catalog"))
from demo import Graph, np
from wordpiece import WordPiece


def main():
    folder = ROOT / "devkit-runtime/models"
    tokenizer = WordPiece(folder / "minilm-embed-vocab.txt")
    with Graph(folder / "minilm-embed.rknn") as graph:
        print("\x1eREADY", flush=True)
        for line in sys.stdin:
            images, total = map(int, line.split())
            if images or not 1 <= total <= 8:
                raise ValueError("Invalid MiniLM batch.")
            elapsed = 0
            for i in range(total):
                tokens, n = tokenizer.inputs(graph, Path(f"{i}.txt").read_text(encoding="utf-8"))
                start = time.monotonic()
                output = graph.run(*tokens)[0].squeeze()
                elapsed += time.monotonic() - start
                vector = output[:n].mean(axis=0) if output.ndim == 2 else output
                if vector.shape != (384,):
                    raise ValueError("Invalid MiniLM embedding.")
                vector.astype(np.float32).tofile(f"{i}.f32")
            print(f"search_ms {elapsed * 1000:.3f}\n\x1eREADY", flush=True)


if __name__ == "__main__":
    main()
