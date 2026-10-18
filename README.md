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
```

---

## ☁️ AWS Infrastructure

The application was deployed using a custom AWS network instead of relying on the default VPC.

### Network Layer

* Custom VPC — `10.0.0.0/16`
* Public subnet — `10.0.0.0/24`
* Internet Gateway
* Route table
* Security Group
* Elastic IP
* SSH access restricted to the administrator's IP
* HTTP/HTTPS access for public application traffic

The custom VPC, public subnet, Internet Gateway, route table and Security Group were configured manually.

### Compute

* AWS EC2
* Ubuntu Server
* Node.js
* Express.js
* PM2
* systemd

PM2 is configured with systemd startup persistence so the application can continue running after server reboots.

### Storage

* AWS S3
* Private bucket
* Block Public Access enabled
* Application accesses files through backend-controlled IAM permissions

### Database

* MongoDB Atlas
* M0 free tier
* Network access restricted to the EC2 Elastic IP

### Web Server

* Nginx
* Reverse proxy
* HTTPS termination
* Let's Encrypt TLS certificate
* Automatic certificate renewal

### Security

* AWS IAM
* Least-privilege access
* JWT authentication
* RBAC
* Email OTP
* Private S3 storage
* IP-restricted database access
* ClamAV malware scanning

---

## 🔐 Authentication & Authorization

Obsidian Auth implements multiple layers of authentication and authorization.

### JWT Authentication

User sessions are secured using JWT-based authentication.

### Role-Based Access Control

The application supports role-based access control for:

* Admin
* Manager
* User

Roles determine the level of access and privileges available within the application.

### Email OTP Authentication

Email-based OTP authentication provides an additional authentication factor during login.

The OTP delivery system uses Gmail SMTP with an application password.

---

## 🛡️ Security Architecture

Security was implemented across multiple layers of the application and infrastructure.

### IAM Least Privilege

A dedicated IAM user is used for application S3 access.

The custom policy is restricted to a single S3 bucket and allows only:

```text
s3:ListBucket
s3:PutObject
s3:GetObject
s3:DeleteObject
```

No administrator or root credentials are used by the application.

### Private S3 Storage

The S3 bucket remains private with Block Public Access enabled.

Files are accessed through the backend rather than exposing public S3 URLs.

### Database Protection

MongoDB Atlas network access is restricted to the EC2 instance's Elastic IP.

### Malware Scanning

Uploaded files are scanned using ClamAV before being stored in S3.

### HTTPS

Nginx handles TLS termination using a Let's Encrypt certificate.

---

## 🔄 Request Flow

```text
1. User opens the application
            │
            ▼
2. HTTPS request
            │
            ▼
3. Nginx
   TLS termination
            │
            ▼
4. Node.js / Express
            │
       ┌────┼─────┐
       ▼    ▼     ▼
    MongoDB S3    SMTP
             │
             ▼
           ClamAV
```

The request enters through HTTPS, Nginx terminates TLS and reverse-proxies traffic to the Node.js application running on `localhost:5000`. Express then communicates with MongoDB Atlas, AWS S3 and the email service as required. Uploaded files pass through ClamAV before being stored.

---

## 🧰 Technology Stack

### Cloud

* AWS EC2
* AWS VPC
* AWS S3
* AWS IAM
* Elastic IP
* Security Groups

### Backend

* Node.js
* Express.js

### Frontend

* HTML
* CSS
* JavaScript

### Database

* MongoDB Atlas

### Authentication

* JWT
* RBAC
* Email OTP

### Infrastructure

* Ubuntu Linux
* Nginx
* PM2
* systemd
* Let's Encrypt
* Certbot

### Security

* IAM least privilege
* Private S3
* ClamAV
* IP-restricted database access
* HTTPS

### Version Control

* Git
* GitHub

---

## 📂 Project Structure

```text
ObsidianAuth/
│
├── backend/
│   ├── server.js
│   ├── routes/
│   ├── controllers/
│   ├── config/
│   └── ...
│
├── public/
│   ├── HTML
│   ├── CSS
│   └── JavaScript
│
├── screenshots/
│   ├── login.png
│   ├── dashboard.png
│   ├── users.png
│   └── files.png
│
├── .gitignore
├── README.md
└── ...
```

The frontend is served statically by Express, allowing the frontend and backend to run on the same EC2 instance.

---

## ⚙️ Deployment

The application was deployed manually on AWS using the following process:

```text
Custom VPC
    ↓
Public Subnet
    ↓
Internet Gateway
    ↓
Route Table
    ↓
Security Group
    ↓
EC2 Ubuntu
    ↓
Node.js + Express
    ↓
PM2
    ↓
Nginx
    ↓
Let's Encrypt HTTPS
    ↓
MongoDB Atlas + AWS S3
    ↓
ClamAV Malware Scanning
```

### Deployment Components

1. Created a custom VPC
2. Created a public subnet
3. Attached an Internet Gateway
4. Configured the route table
5. Created a restricted Security Group
6. Launched an Ubuntu EC2 instance
7. Associated an Elastic IP
8. Installed Node.js and Git
9. Installed and configured PM2
10. Deployed the application
11. Configured environment variables
12. Configured MongoDB Atlas
13. Configured AWS S3 and IAM
14. Installed Nginx
15. Configured HTTPS using Let's Encrypt
16. Configured Gmail SMTP for OTP
17. Installed ClamAV
18. Configured PM2 startup persistence

---

## ❤️ Health Monitoring

The application includes a `/health` endpoint that reports the status of important services including:

* Application
* Database
* S3
* Malware scanner

Example:

```bash
curl http://localhost:5000/health
```

The health endpoint is used to verify database, storage and scanner status after deployment or configuration changes.

---

## 🔧 Server Management

PM2 is used to manage the Node.js application.

```bash
pm2 status
```

View application logs:

```bash
pm2 logs obsidian-auth --lines 30 --nostream
```

Restart after configuration changes:

```bash
pm2 restart obsidian-auth --update-env
```

Check Nginx configuration:

```bash
sudo nginx -t
```

Reload Nginx:

```bash
sudo systemctl reload nginx
```

Check certificate renewal:

```bash
sudo certbot renew --dry-run
```

---

## 🔒 Environment Variables

Sensitive configuration is stored using environment variables rather than hardcoded values.

Example:

```env
NODE_ENV=production
PORT=5000

MONGO_URI=

JWT_SECRET=
JWT_EXPIRE=1d

DEFAULT_ADMIN_EMAIL=
DEFAULT_ADMIN_PASSWORD=

FRONTEND_URL=
CORS_ORIGINS=

EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_USER=
EMAIL_PASS=
EMAIL_FROM=

AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
AWS_REGION=
AWS_BUCKET_NAME=
```

> **Security:** Never commit `.env`, AWS credentials, database credentials, JWT secrets, SMTP passwords or private keys to GitHub.

---

## 📚 Key Cloud Concepts Demonstrated

This project provided hands-on implementation of:

* AWS VPC networking
* Public subnet configuration
* Internet Gateway
* Route tables
* Security Groups
* EC2 deployment
* Elastic IP
* IAM users and policies
* Least-privilege access
* S3 private storage
* Linux server administration
* Nginx reverse proxy
* HTTPS/TLS
* Let's Encrypt
* PM2 process management
* systemd service persistence
* MongoDB network restrictions
* Environment-based configuration
* Cloud application deployment
* Malware scanning
* Authentication and authorization

---

## 🎯 What I Learned

Through this project, I gained practical experience in deploying and maintaining a cloud-hosted application rather than only developing it locally.

Key areas included:

* Designing a basic AWS network from scratch
* Deploying applications on Linux EC2
* Configuring Nginx as a reverse proxy
* Securing AWS resources using least-privilege IAM
* Managing private cloud storage with S3
* Configuring HTTPS for a production application
* Managing Node.js applications with PM2
* Troubleshooting Linux and cloud deployment issues
* Implementing layered application and infrastructure security
* Managing environment-based production configuration

---

## 🚀 Future Improvements

Potential improvements include:

* AWS Application Load Balancer
* Auto Scaling
* CloudWatch monitoring and alarms
* CI/CD pipeline using GitHub Actions
* Infrastructure as Code using Terraform
* Separate frontend hosting using S3/CloudFront
* AWS Secrets Manager for sensitive credentials
* Private EC2 architecture with NAT Gateway
* Centralized application logging

---

## 👨‍💻 Author

### Shashank M

**Cloud & Networking Enthusiast | AWS | Azure | Linux | Networking**

📧 [shashankm1606@gmail.com](mailto:shashankm1606@gmail.com)

🔗 GitHub: https://github.com/Shashankm16







---

## ⭐ Project

If you find this project useful or interesting, consider giving the repository a ⭐.

