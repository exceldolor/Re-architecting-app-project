# Re-architecting-app-project
This project is a simple 3 tier node app deployed initially on a single AWS server, then re-architected the app to use rds for database, public subnet for frontend and private subnet for the backend api.

Presentation tier: is frontend/index.html served by Nginx.  
Logic tier: has backend/server.js, an Express API with GET/POST /api/notes and /api/health.  
Data tier: uses PostgreSQL, with the notes table created automatically on startup.

Nginx serves the page and proxies /api/ to the backend, so the browser only ever talks to the frontend server. That is what makes the later split easy. There is a  README in the three-tier-app folder for the single-server deploy commands using an Ubuntu EC2 instance.

## Re-architecting on AWS

Target layout

Internet → [Public subnet: Nginx frontend EC2] → [Private subnet: Node API EC2] → [Private DB subnets: RDS PostgreSQL]

### Step 1: Create the VPC and subnets

Create a VPC with CIDR 10.0.0.0/16.  
Create six subnets across two AZs (RDS requires a subnet group spanning at least two AZs):  
Public: 10.0.10.0/24 (AZ a) and 10.0.11.0/24 (AZ b). 
Private app: 10.0.20.0/24 and 10.0.21.0/24.  
Private DB: 10.0.20.0/24 and 10.0.31.0/24. 
Create an Internet Gateway and attach it to the VPC.  
Create a NAT Gateway in a public subnet, with an Elastic IP. The private backend needs it to install packages.  
Create route tables:
Public: 0.0.0.0/0 → Internet Gateway. Associate it with the public subnets.
Private app: 0.0.0.0/0 → NAT Gateway. Associate it with the private app subnets.  
Private DB: local routes only. Associate it with the DB subnets.

### Step 2: Create security groups (chained, so each tier only accepts traffic from the one before it)

SG	Inbound
sg-frontend	80/443 from 0.0.0.0/0
sg-backend	3000 from sg-frontend
sg-db	5432 from sg-backend

Don't open SSH anywhere. Use SSM Session Manager instead (attach an IAM role with AmazonSSMManagedInstanceCore to both EC2 instances).

### Step 3: Create the RDS database

Create a DB subnet group using the two private DB subnets.  
Launch RDS PostgreSQL with these settings:  
Public access set to No
Security group sg-db
Your subnet group
Multi-AZ if you want high availability
Note the endpoint, e.g. mydb.xxxx.us-east-1.rds.amazonaws.com.  
Store the DB password in Secrets Manager or SSM Parameter Store rather than in a plain .env file.

### Step 4: Launch the backend in the private subnet

Launch an EC2 instance in a private app subnet with no public IP and sg-backend.
Connect through SSM Session Manager.  
Install Node and pm2, then get the code onto the instance. Use git clone through the NAT, or pull the zip from S3. 
```
sudo apt update && sudo apt install -y postgresql nodejs npm git
sudo npm i -g pm2
git clone https://github.com/exceldolor/Re-architecting-app-project.git
```
Create backend/.env: 
```
cd backend && cp .env.example .env   # edit the .env as follows
```
DB_HOST=<rds-endpoint>
DB_USER=appuser
DB_PASSWORD=<from secrets>
DB_NAME=notesdb
DB_SSL=true  

Run npm install and pm2 start server.js,   
```
npm install
pm2 start server.js --name notes-api && pm2 save && pm2 startup
```
then check curl localhost:3000/api/health. It should return {"status":"ok"}, which confirms the backend can reach RDS. or run this to confirm
```
PGSSLMODE=require psql -h notes-db.c1eugkg6mz7h.eu-north-1.rds.amazonaws.com -U postgres -d postgres

psql -h db.cy3wmuom4tq6.us-east-1.rds.amazonaws.com -U postgres -d postgres -p 5432
```
Note the instance's private IP, e.g. 10.0.11.25.

### Step 5: Migrate the existing data if needed

On the old server, run pg_dump -U appuser notesdb > notes.sql.
Move the file to the backend instance (via S3 works well).
Restore it with psql -h <rds-endpoint> -U appuser -d notesdb -f notes.sql. Install the postgresql-client package on the backend instance first.

### Step 6: Launch the frontend in the public subnet

Launch an EC2 instance in a public subnet with sg-frontend and a public IP (an Elastic IP is better).
Install Nginx and copy index.html to /var/www/app.
```
sudo apt update && sudo apt install -y nginx git
git clone https://github.com/exceldolor/Re-architecting-app-project.git
cd Re-architecting-app-project/three-tier-app/
sudo mkdir -p /var/www/app && sudo cp frontend/index.html /var/www/app/
```
In nginx.conf, change the proxy target to the backend's private IP: proxy_pass http://10.0.11.25:3000;
```
sudo cp frontend/nginx.conf /etc/nginx/sites-available/app
sudo ln -sf /etc/nginx/sites-available/app /etc/nginx/sites-enabled/app
sudo rm -f /etc/nginx/sites-enabled/default0
sudo nginx -t && sudo systemctl reload nginx
```

### Step 7: Test and cut over

Open http://<frontend-public-ip>, add a note, and check it appears.  
Confirm the backend and RDS are not reachable from the internet.  
Point your domain at the new frontend using Route 53, then shut down the old single server once you're happy.

### step 8: create Web-server 2 for portfoilo
**Implementation Steps**

Created an AWS EC2 instance.

Configured SSH and HTTP security group rules.

Connected to the Ubuntu instance through SSH.

Updated Ubuntu packages.

**### installed and enabled Apache2 copy the code bellow**

#!/bin/bash
# Update package lists
sudo apt-get update -y
# Install Apache
sudo apt-get install apache2 -y
# Enable Apache to start on boot
sudo systemctl enable apache2
# Start Apache service
sudo systemctl start apache2

Created a custom HTML portfolio webpage.
cd /var/www/html
paste the profolio html file * sudo nano index.htlm
Tested web server availability using a browser and curl.

### Step 9: Recommended improvements

Put an Application Load Balancer in front of the frontend, with an ACM certificate for HTTPS.  
Then you can run frontend instances in both public subnets.  
Put an internal ALB in front of the backend and run it in an Auto Scaling Group across both private app subnets. Point Nginx at the internal ALB DNS name instead of a single IP.  
Add VPC endpoints for SSM and S3 so private instances rely less on the NAT.
Enable automated RDS backups and use the RDS CA bundle (rejectUnauthorized: true) instead of the relaxed SSL setting in the sample code.  
Once this works, you could also host the static frontend on S3 + CloudFront, which removes the frontend EC2 entirely.


## MIT License

### Copyright (c) 2026 Exceldolor

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
