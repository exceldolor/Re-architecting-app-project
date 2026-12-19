# Re-architecting-app-project
This project is a simple 3 tier node app deployed on a single AWS server, then re-architect the app on aws to use rds for database, public subnet for frontend and private subnet for the backend api

The zip, three-tier-app.zip, holds a notes app with three tiers:

Presentation: frontend/index.html served by Nginx.  
Logic: backend/server.js, an Express API with GET/POST /api/notes and /api/health.  
Data: PostgreSQL, with the notes table created automatically on startup.

Nginx serves the page and proxies /api/ to the backend, so the browser only ever talks to the frontend server. That is what makes the later split easy. The README in the zip has the single-server deploy commands for an Ubuntu EC2 instance.

## Re-architecting on AWS

Target layout

Internet → [Public subnet: Nginx frontend EC2] → [Private subnet: Node API EC2] → [Private DB subnets: RDS PostgreSQL]

### Step 1: Create the VPC and subnets

Create a VPC with CIDR 10.0.0.0/16.  
Create six subnets across two AZs (RDS requires a subnet group spanning at least two AZs):  
Public: 10.0.1.0/24 (AZ a) and 10.0.2.0/24 (AZ b). 
Private app: 10.0.11.0/24 and 10.0.12.0/24.  
Private DB: 10.0.21.0/24 and 10.0.22.0/24. 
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
Create backend/.env:
DB_HOST=<rds-endpoint>
DB_USER=appuser
DB_PASSWORD=<from secrets>
DB_NAME=notesdb
DB_SSL=true. 
Run npm install and pm2 start server.js, then check curl localhost:3000/api/health. It should return {"status":"ok"}, which confirms the backend can reach RDS.  
Note the instance's private IP, e.g. 10.0.11.25.

### Step 5: Migrate the existing data

On the old server, run pg_dump -U appuser notesdb > notes.sql.
Move the file to the backend instance (via S3 works well).
Restore it with psql -h <rds-endpoint> -U appuser -d notesdb -f notes.sql. Install the postgresql-client package on the backend instance first.

### Step 6: Launch the frontend in the public subnet

Launch an EC2 instance in a public subnet with sg-frontend and a public IP (an Elastic IP is better).
Install Nginx and copy index.html to /var/www/app.
In nginx.conf, change the proxy target to the backend's private IP:
proxy_pass http://10.0.11.25:3000;
Run sudo nginx -t && sudo systemctl reload nginx.

### Step 7: Test and cut over

Open http://<frontend-public-ip>, add a note, and check it appears.  
Confirm the backend and RDS are not reachable from the internet.  
Point your domain at the new frontend using Route 53, then shut down the old single server once you're happy.

### Step 8: Recommended improvements

Put an Application Load Balancer in front of the frontend, with an ACM certificate for HTTPS.  
Then you can run frontend instances in both public subnets.  
Put an internal ALB in front of the backend and run it in an Auto Scaling Group across both private app subnets. Point Nginx at the internal ALB DNS name instead of a single IP.  
Add VPC endpoints for SSM and S3 so private instances rely less on the NAT.
Enable automated RDS backups and use the RDS CA bundle (rejectUnauthorized: true) instead of the relaxed SSL setting in the sample code.  
Once this works, you could also host the static frontend on S3 + CloudFront, which removes the frontend EC2 entirely.
