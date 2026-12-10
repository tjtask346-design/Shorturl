# Install Shortlinx => npm install -g shortlinx

# ১) Verify auth
shortlinx whoami
# ✓ Signed in as:
#   Name:  Your Name
#   Email: you@gmail.com

# ২) Create a test link
shortlinx shorten https://github.com -a cli-test-1
# ✓ Short link created
#   https://shortlinx.cc.cd/cli-test-1

# ৩) List
shortlinx list

# ৪) Stats (উপরের list-এ id কপি করুন)
shortlinx stats <id> -r 7d

# ৫) Aliases
shortlinx aliases

# ৬) Toggle
shortlinx toggle <id>

# ৭) Delete
shortlinx delete <id> -y
