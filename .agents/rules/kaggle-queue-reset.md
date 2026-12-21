# Kaggle Queue Reset Rule (`saur-abah`)

Whenever running or monitoring Kaggle batch jobs (`scripts/03_kaggle_burst.py` or `kaggle kernels push`):

1. If kernel status remains `QUEUED` for more than **30 minutes (`QUEUED > 30 menit`, `--max-queue-sec 1800`)**, **do not just push over it or wait indefinitely**.
2. First stop all local polling processes and stop/delete all queued or active Kaggle kernel sessions (`kaggle kernels delete -y <KAGGLE_KERNEL>`, e.g. `thehanifz/saur-abah-burst-worker`).
3. Only after confirming the stale session/kernel is cleared, start the Kaggle burst push cleanly from the beginning.
4. Keep `.venv/bin/kaggle` lookup free of `.resolve()` on `sys.executable`, and preserve Python 3.13 container compatibility in `kaggle-worker/burst_kernel.py` (`rembg` `new_session("u2net")`, `wave` + `numpy` 16 kHz `np.float32` input for `faster-whisper`, and `nvidia/*/lib` `LD_LIBRARY_PATH` + `CPU int8` fallback).
