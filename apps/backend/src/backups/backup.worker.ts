// #==========# PROCESO DE TRABAJO INDEPENDIENTE DEL CICLO HTTP #==========#
import { BackupRunner } from "./backup.runner.js";
import { backupId } from "./backup.store.js";
const id = backupId(process.argv[2]);
new BackupRunner()
  .run(id)
  .then((job) => {
    process.exitCode = job.state === "success" ? 0 : 1;
  })
  .catch(() => {
    process.exitCode = 1;
  });
