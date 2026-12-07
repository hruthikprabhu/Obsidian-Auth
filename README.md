# 🔐 Obsidian Auth

### Cloud-Deployed Digital Identity & Access Management System

Obsidian Auth is a cloud-hosted Identity and Access Management (IAM) application designed to securely manage user identities, authentication, roles, access privileges, and file storage.

The application implements **JWT-based authentication, Role-Based Access Control (RBAC), email-based OTP authentication, secure AWS S3 storage, and malware scanning for uploaded files**.

The application is deployed end-to-end on **AWS EC2** with a custom VPC, Nginx reverse proxy, HTTPS, MongoDB Atlas, AWS S3, IAM least-privilege access, PM2 process management, and ClamAV malware scanning.

---

## 🚀 Live Application

**Live Demo:** https://13.205.188.169.nip.io

> The application is hosted on AWS EC2 and served over HTTPS using Nginx and a Let's Encrypt TLS certificate.

---

## 📸 Application Preview

### Login & Authentication
<img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/ac61a664-e3b5-484b-93bf-cd7aa5d67485" />

### Dashboard

<img width="1919" height="860" alt="image" src="https://github.com/user-attachments/assets/07171d4f-b9ee-4dca-a6c5-afc5a45db1c7" />

### User Management

<img width="1919" height="864" alt="image" src="https://github.com/user-attachments/assets/e3627ba9-8eeb-493f-a3bf-4ef3a6930b25" />

### File Management

<img width="1918" height="872" alt="image" src="https://github.com/user-attachments/assets/50720b04-0757-4d31-97c6-c7065130f637" />

---

## 🏗️ Architecture

```text
                         ┌──────────────────┐
                         │      User        │
                         │    Browser       │
                         └────────┬─────────┘
                                  │
                                  │ HTTPS :443
                                  ▼
                         ┌──────────────────┐
                         │      Nginx       │
                         │ Reverse Proxy +  │
                         │   TLS/HTTPS      │
                         └────────┬─────────┘
                                  │
                                  │ localhost:5000
                                  ▼
                    ┌──────────────────────────┐
                    │      Node.js / Express   │
                    │      Obsidian Auth       │
                    └───────────┬──────────────┘
                                │
             ┌──────────────────┼──────────────────┐
             │                  │                  │
             ▼                  ▼                  ▼
      ┌──────────────┐   ┌──────────────┐   ┌──────────────┐
      │  MongoDB     │   │   AWS S3     │   │   Gmail      │
      │    Atlas     │   │ Private      │   │    SMTP      │
      │              │   │ Bucket       │   │    / OTP     │
      └──────────────┘   └──────────────┘   └──────────────┘
                                │
                                ▼
                         ┌──────────────┐
                         │   ClamAV     │
                         │   Malware    │
                         │   Scanning   │
                         └──────────────┘


                         AWS Infrastructure

                  ┌──────────────────────────┐
                  │       Custom VPC         │
                  │       10.0.0.0/16        │
                  │                          │
                  │  ┌────────────────────┐  │
                  │  │ Public Subnet      │  │
                  │  │ 10.0.0.0/24       │  │
                  │  │                    │  │
                  │  │   EC2 Ubuntu       │  │
                  │  │   Node.js          │  │
                  │  │   PM2              │  │
                  │  │   Nginx            │  │
                  │  │                    │  │
                  │  └────────────────────┘  │
                  │                          │
                  │ Internet Gateway         │
                  │ Route Table              │
                  │ Security Group           │
                  │ Elastic IP               │
                  └──────────────────────────┘
