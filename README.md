# Database Replication Simulation using Docker

Simulasi **Database Replication** berbasis **Node.js**, **Docker**, dan **Web Dashboard** untuk mempelajari konsep replikasi database pada sistem terdistribusi. Proyek ini mengimplementasikan beberapa topologi replikasi beserta perbedaan mekanisme **Synchronous** dan **Asynchronous**.

---

## 👤 Informasi Mahasiswa

**Nama** : Miftahul Jannah  
**NIM** : (105841116023)  
**Kelas** : RPL A  

---

## 📖 Deskripsi Proyek

Proyek ini bertujuan untuk mensimulasikan mekanisme replikasi database menggunakan beberapa node yang berjalan di dalam container Docker. Dashboard web disediakan untuk memudahkan monitoring kondisi setiap node serta melakukan pengujian berbagai skenario replikasi.

Topologi yang disimulasikan meliputi:

- Master-Slave Asynchronous
- Master-Slave Synchronous
- Master-Master Asynchronous
- Master-Master Synchronous

---

## ✨ Fitur

- Simulasi Master-Slave Asynchronous
- Simulasi Master-Slave Synchronous
- Simulasi Master-Master Asynchronous
- Simulasi Master-Master Synchronous
- REST API untuk operasi Read dan Write
- Dashboard Monitoring berbasis Web
- Monitoring seluruh node secara real-time
- Simulasi Replication Lag
- Simulasi Write Read-Only pada Slave
- Simulasi Konflik Data (Master-Master)
- Resolusi Konflik menggunakan **Last Write Wins (LWW)**
- Health Check setiap node

---

## 🛠️ Teknologi yang Digunakan

- Node.js
- Express.js
- Docker
- Docker Compose
- HTML
- CSS
- JavaScript

---

## 📂 Struktur Project

```
database-replication-simulation/
│
├── dashboard/
│   ├── public/
│   ├── Dockerfile
│   ├── package.json
│   └── server.js
│
├── node-app/
│   ├── Dockerfile
│   ├── package.json
│   └── server.js
│
├── docker-compose.yml
└── README.md
```

---

## 🚀 Cara Menjalankan

### 1. Clone Repository

```bash
git clone https://github.com/USERNAME/database-replication-simulation.git
```

Masuk ke folder project.

```bash
cd database-replication-simulation
```

---

### 2. Build dan Jalankan Docker

```bash
docker compose up --build -d
```

---

### 3. Cek Container

```bash
docker ps
```

Pastikan seluruh container berjalan.

---

### 4. Akses Dashboard

Buka browser dan akses:

```
http://localhost:8081
```

---

## 🧪 Skenario Pengujian

### Master-Slave Asynchronous

- Write dilakukan pada Master
- Replikasi berjalan di background
- Dashboard menampilkan Replication Lag

---

### Master-Slave Synchronous

- Write menunggu ACK dari seluruh Slave
- Jika salah satu Slave mati maka write ditolak
- Menampilkan status **REPLICA_UNAVAILABLE**

---

### Master-Master Asynchronous

- Kedua Master dapat menerima Write
- Konflik data dapat terjadi
- Konflik diselesaikan menggunakan **Last Write Wins (LWW)**

---

### Master-Master Synchronous

- Kedua Master melakukan sinkronisasi sebelum Write selesai
- Menunggu ACK dari peer
- Menjaga konsistensi data antar node

---

## 📊 Dashboard

Dashboard menyediakan fitur monitoring, antara lain:

- Status seluruh node
- Isi database setiap node
- Replication Lag
- Activity Log
- Konflik Master-Master
- Perbandingan data antar cluster
- Simulasi berbagai skenario replikasi

Dashboard dapat diakses melalui:

```
http://localhost:8081
```

---

## 📸 Hasil Pengujian

Pengujian yang dilakukan meliputi:

- Pengujian Write pada Master-Slave Asynchronous
- Pengujian Slave Down pada Master-Slave Synchronous
- Pengujian Konflik pada Master-Master Asynchronous
- Pengujian Sinkronisasi pada Master-Master Synchronous

---

## 📚 Konsep yang Dipelajari

- Database Replication
- Distributed Database
- Eventual Consistency
- Strong Consistency
- Replication Lag
- Read Only Replica
- Conflict Resolution
- Last Write Wins (LWW)
- Docker Networking
- REST API

---
