---
title: Using a database
order: 12
summary: The db package's common interface with the SQLite driver, and errors that come back as values.
spec: [III.7]
verified: 0.22.0
sources: [https://github.com/iyilang/db/blob/v0.6.0/README.md, https://github.com/iyilang/sqlite/blob/v0.6.0/README.md, https://github.com/iyilang/pg/blob/v0.6.0/README.md, https://github.com/iyilang/mysql/blob/v0.3.0/README.md]
---

`github.com/iyilang/db` is the common database interface, and drivers plug into it: `sqlite`, `pg` for PostgreSQL and `mysql`. This chapter uses SQLite, because it needs no server. On Linux, install `libsqlite3-dev` first; macOS has the library already.

## Two requirements

Your program imports both the interface and the driver, so the project requires both. These commands print dependency reports; their output is omitted here:

```console
$ iyi get github.com/iyilang/sqlite --as sqlite
$ iyi get github.com/iyilang/db --as db
```

The project's `iyi.mod` then contains:

```text
module notes

require github.com/iyilang/sqlite v0.6.0 as sqlite
require github.com/iyilang/db v0.6.0 as db
```

If you require only the driver, `import db` fails: the driver depends on `db`, but a dependency's dependency is not yours to import until your `iyi.mod` asks for it.

## A table in memory

Put this program in `notes.iyi` inside the project with those two requirements:

```iyi fragment
module notes

import db
import db/db/errors::{DBError}
import sqlite

def run : Nil | DBError
  Db.open("sqlite3::memory:") do |db|
    db.exec("create table notes (body text)")!
    db.exec("insert into notes values (?)", "iyi is Turkish for good")!
    db.exec("insert into notes values (?)", "modules compile against declarations")!
    puts db.scalar("select count(*) from notes")!
  end
end

case run
in Nil     then puts "done"
in DBError then puts "failed: #{it.message}"
end
```

```console
$ iyi run notes.iyi
2
done
```

Every call that touches the database can fail, so every one returns a `DBError` as a value, and each `!` passes it up to `run`, whose return type says it can. Importing `sqlite` is what registers the driver for `sqlite3:` addresses.

Module paths inside a package start with the short name you chose, then the module's path in the package. That is why the error type comes from `db/db/errors`.

> [!NOTE]
> The SQLite driver is a port of crystal-sqlite3, written in iyi with no Crystal code underneath. It needs iyi 0.22.0 or later, because 0.22.0 writes `iyi.sum` lines that 0.21.0 cannot read.
