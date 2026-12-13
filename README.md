# Cloud Cost Calculator

A static website that estimates AWS costs for the Mumbai region (`ap-south-1`).
It is unofficial and not affiliated with AWS.

## Features

- 22 services across compute, storage, database, networking, monitoring and security
- Estimates for any period in hours, days, months or years
- Quick setups: web app, static site, serverless API
- Service search, editable rates, itemised breakdown and CSV download

## Files

| File | Purpose |
|---|---|
| `index.html` | Page structure |
| `style.css` | Styling |
| `script.js` | Services, rates and calculations |

No build step or database. To run locally, open `index.html` in a browser.

## Architecture

```
Internet -> ALB -> EC2 instances (Auto Scaling group, 2 AZs) -> EFS
```

- **VPC:** 2 public subnets in 2 Availability Zones, no NAT gateway
- **ALB:** distributes traffic and health-checks instances
- **ASG:** keeps 2 to 4 instances running
- **EFS:** holds the website files shared by all instances
- **IAM:** instance role for Session Manager access

## Deployment

1. Push these files to a public GitHub repository.
2. Create a VPC with 2 public subnets and DNS hostnames enabled.
3. Create security groups:

   | Group | Inbound port | Source |
   |---|---|---|
   | `alb-sg` | 80 | `0.0.0.0/0` |
   | `ec2-sg` | 80 | `alb-sg` |
   | `efs-sg` | 2049 | `ec2-sg` |

4. Create an EFS file system with a mount target in both subnets (`efs-sg`).
5. Create an EC2 IAM role with `AmazonSSMManagedInstanceCore`.
6. Create a launch template: Amazon Linux 2023, `t3.micro`, `ec2-sg`, the IAM role,
   auto-assign public IP enabled, and this user data:

   ```bash
   #!/bin/bash
   set -e
   dnf install -y httpd amazon-efs-utils git
   mkdir -p /var/www/html
   echo "fs-XXXXXXXX:/ /var/www/html efs _netdev,tls 0 0" >> /etc/fstab
   mount -a -t efs

   # The first server copies the site onto EFS
   if [ ! -f /var/www/html/index.html ]; then
     git clone https://github.com/YOUR_USER/YOUR_REPO.git /tmp/site
     cp /tmp/site/{index.html,style.css,script.js} /var/www/html/
   fi

   systemctl enable --now httpd
   ```

7. Create an HTTP target group (health check `/index.html`) and an internet-facing ALB using `alb-sg`.
8. Create an Auto Scaling group (min 2, desired 2, max 4) in both subnets,
   attach the target group and enable ELB health checks.
9. Open `http://<ALB-DNS-name>`.

## Testing high availability

Terminate one instance. The site should stay available and the Auto Scaling group should launch a replacement.

## Updating the site

Connect to any instance with Session Manager and copy the new files into `/var/www/html`.

## Changing rates

Edit the values in `script.js`. To try a rate without saving it, use **Edit rates** on the page.

## Limitations

- Estimates exclude tax, and many other charges such as snapshots and backups.
- Rates marked `*` are unverified. Others come from third-party sites (December 2026).
  Check AWS pricing before relying on any figure.
- The site is served over HTTP only.

## Cleanup

Delete in this order to avoid charges: Auto Scaling group, ALB, target group, EFS, VPC.
