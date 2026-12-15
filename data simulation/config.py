def load_config():
    config = {}
    with open(".env", "r") as env:
        for line in env:
            key = line.split("=")[0].rstrip()
            value = line.split("=")[1].strip()
            config[key] = value

    return config

if __name__ == '__main__':
    config = load_config()
    print(config)
