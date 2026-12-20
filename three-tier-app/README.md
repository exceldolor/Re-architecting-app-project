# Simple 3-Tier Notes App (on single AWS EC2 server)

Tiers: Nginx + static HTML (presentation) -> Node/Express (logic) -> PostgreSQL (data)

## Deploy on one EC2 instance (Ubuntu 22.04/24.04, security group: 22 from your IP, 80 from anywhere)

sudo apt update && sudo apt install -y nginx postgresql nodejs npm  
sudo npm i -g pm2

# Database
sudo -u postgres psql -c "CREATE USER appuser WITH PASSWORD 'change_me';"  
sudo -u postgres psql -c "CREATE DATABASE notesdb OWNER appuser;"

# Backend
rsync -avz --exclude 'node_modules' --exclude '.git' -e "ssh -i ~/new-key.pem" backend frontend ubuntu@16.170.X.58:/home/ubuntu/

cd backend && cp .env.example .env   # edit DB_PASSWORD
npm install
pm2 start server.js --name notes-api && pm2 save && pm2 startup

# Frontend
sudo mkdir -p /var/www/app && sudo cp ../frontend/index.html /var/www/app/
sudo cp ../frontend/nginx.conf /etc/nginx/sites-available/app
sudo ln -sf /etc/nginx/sites-available/app /etc/nginx/sites-enabled/app
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx

Open http://<EC2-public-IP>
Add notes on the app

then inspect from the database the nates data added

connect with this command,
psql -U appuser -d notesdb -h localhost

input the Password for user appuser: # note that the password won't show

To list all tables, run \dt
notesdb=> \dt

        List of relations
 Schema | Name  | Type  |  Owner  
--------+-------+-------+---------
 public | notes | table | appuser
(1 row)

To show all data in the table, run 

notesdb=> SELECT * FROM notes;
 id |               text               |          created_at           
----+----------------------------------+-------------------------------
  1 | This is my first note today      | 2026-12-19 19:12:56.367021+00
  2 | This is my second note for today | 2026-12-19 19:13:26.955937+00
(2 rows)

